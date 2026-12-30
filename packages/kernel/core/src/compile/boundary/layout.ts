import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath, isJsonStructurallyEqual } from '@retikz/foundation';
import type { CenteredBox, Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, lerp, point } from '@retikz/math';

import type { BoundaryDefinition, ConnectionEnvelope, ConnectionEnvelopeKind } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import { rectangleShape } from '../../providers';
import type { CanonicalNodeBoundary } from '../../resolve';
import {
  boundaryKey,
  guardProviderOutput,
  createContractViolationError,
  createLayoutProbeRecoverableError,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  safeThrownDetail,
} from '../../resolve';
import type { IRAnchorRef, IRBoundary, IRPosition } from '../../schemas';
import type { Side } from '../../shared';
import { boundsConnectionEnvelope, CenterAnchor, isAnchor, rect } from '../../shared';
import {
  applyScopeTransform,
  BuiltinCompileWarningCode,
  inverseScopeTransform,
  snapshotProviderPosition,
} from '../_shared';
import { calculateExpandedBoundaryRect } from './projection';
import type { BoundaryResolution, BoundaryState, BoundaryVisualResolution, CompiledBoundaryGeometry } from './types';

/** 校验 Shape definition 返回的安全包络 */
const snapshotConnectionEnvelope = (
  shapeName: string,
  kind: ConnectionEnvelopeKind,
  envelope: ConnectionEnvelope,
  irPath?: PropertyPath,
): { halfWidth: number; halfHeight: number } => {
  const path = irPath ?? [];
  const { halfWidth, halfHeight } = envelope;
  if (!Number.isFinite(halfWidth) || !Number.isFinite(halfHeight) || halfWidth <= 0 || halfHeight <= 0) {
    throw createContractViolationError(
      `Shape '${shapeName}' returned an invalid ${kind} connection envelope at ${formatPropertyPath(path)}: expected finite positive half-axes, received [${halfWidth}, ${halfHeight}]`,
    );
  }

  const tolerance = Number.EPSILON * Math.max(1, halfWidth, halfHeight) * 8;
  if (kind === 'circle' && Math.abs(halfWidth - halfHeight) > tolerance) {
    throw createContractViolationError(
      `Shape '${shapeName}' returned an invalid circle connection envelope at ${formatPropertyPath(path)}: half-axes must be equal, received [${halfWidth}, ${halfHeight}]`,
    );
  }

  return { halfWidth, halfHeight };
};

/** 挂载在已缓存包络对象上的不可枚举回退标记，生命周期严格绑定缓存项本身 */
const BOUNDARY_FALLBACK_ENVELOPE = Symbol('boundaryFallbackEnvelope');

/** 挂载在单次求值局部状态上的不可枚举回退种类收集器，避免模块级可变状态 */
const BOUNDARY_FALLBACK_OBSERVER = Symbol('boundaryFallbackObserver');

const readFallbackObserver = (state: BoundaryState | undefined): Set<ConnectionEnvelopeKind> | undefined =>
  state === undefined
    ? undefined
    : (Reflect.get(state, BOUNDARY_FALLBACK_OBSERVER) as Set<ConnectionEnvelopeKind> | undefined);

/** 为单次求值局部状态挂载回退种类追踪器 */
export const trackBoundaryFallbackKinds = (state: BoundaryState, kinds: Set<ConnectionEnvelopeKind>): void => {
  Object.defineProperty(state, BOUNDARY_FALLBACK_OBSERVER, { value: kinds, configurable: true });
};

/** 向当前诊断状态发布一次紧致连接面回退告警；无有效 `warn` 时不占用去重记录 */
export const emitBoundaryTightFallbackWarning = (
  shapeName: string,
  kind: ConnectionEnvelopeKind,
  state: Pick<BoundaryState, 'connectionEnvelopeWarnings' | 'warn'>,
): void => {
  const { connectionEnvelopeWarnings, warn } = state;
  if (warn === undefined || connectionEnvelopeWarnings?.has(kind)) return;
  connectionEnvelopeWarnings?.add(kind);
  warn(
    BuiltinCompileWarningCode.BoundaryTightFallback,
    `Shape '${shapeName}' does not provide a ${kind} connection envelope; falling back to visual bounds.`,
  );
};

/** 解析并缓存视觉 shape 对规则连接面的安全包络矩形 */
const getOrCreateConnectionEnvelope = (
  kind: ConnectionEnvelopeKind,
  visual: BoundaryVisualResolution,
  state: BoundaryState,
) => {
  const { definition, rect: visualRect, params } = visual;
  const { connectionEnvelopeCache, irPath } = state;
  const observer = readFallbackObserver(state);
  // 同一 layout 在局部 / 全局投影后尺寸可能不同，缓存 key 必须包含 rect 几何
  const cacheKey = `${kind}:${visualRect.x}:${visualRect.y}:${visualRect.width}:${visualRect.height}:${visualRect.rotate ?? 0}`;
  const cached = connectionEnvelopeCache?.get(cacheKey);
  if (cached !== undefined) {
    if (Reflect.get(cached, BOUNDARY_FALLBACK_ENVELOPE) === true) {
      observer?.add(kind);
      if (state.warn !== undefined) {
        emitBoundaryTightFallbackWarning(definition.name, kind, state);
        if (state.connectionEnvelopeWarnings === undefined) {
          Reflect.set(cached, BOUNDARY_FALLBACK_ENVELOPE, false);
        }
      }
    }
    return cached;
  }

  const rawOwn = definition.computeConnectionEnvelope?.(visualRect, kind, params);
  const own =
    rawOwn === undefined
      ? undefined
      : guardProviderOutput(`Shape '${definition.name}' connectionEnvelope`, () =>
          snapshotConnectionEnvelope(definition.name, kind, rawOwn, irPath),
        );
  const envelope = own ?? boundsConnectionEnvelope(visualRect, kind);
  const resolved: CenteredBox = {
    ...visualRect,
    width: envelope.halfWidth * 2,
    height: envelope.halfHeight * 2,
  };
  if (own === undefined) {
    observer?.add(kind);
    if (state.connectionEnvelopeWarnings !== undefined || state.warn === undefined) {
      Object.defineProperty(resolved, BOUNDARY_FALLBACK_ENVELOPE, {
        value: true,
        writable: true,
        configurable: true,
      });
    }
    emitBoundaryTightFallbackWarning(definition.name, kind, state);
  }

  connectionEnvelopeCache?.set(cacheKey, resolved);

  return resolved;
};

/** 校验 Boundary provider 解析出的最终矩形 */
const snapshotBoundaryRect = (providerName: string, value: CenteredBox, irPath?: PropertyPath) => {
  const { x, y, width, height, rotate } = value;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    (rotate !== undefined && !Number.isFinite(rotate)) ||
    width <= 0 ||
    height <= 0
  ) {
    throw createContractViolationError(
      `Boundary '${providerName}' resolved an invalid rect at ${formatPropertyPath(irPath ?? [])}: expected finite positive width and height`,
    );
  }

  return { x, y, width, height, ...(rotate === undefined ? {} : { rotate }) };
};

/** 将已解析连接面引用绑定到视觉 rect 并执行 provider 几何 */
const bindBoundary = (
  canonicalBoundary: CanonicalNodeBoundary,
  visual: BoundaryVisualResolution,
  state: BoundaryState,
): BoundaryResolution => {
  const { rect: visualRect } = visual;
  const { irPath } = state;
  if (canonicalBoundary.isShape) {
    return { definition: canonicalBoundary.definition, rect: visualRect, params: canonicalBoundary.params };
  }

  const boundaryDefinition = canonicalBoundary.definition as BoundaryDefinition;
  let resolvedRect = visualRect;
  if (boundaryDefinition.resolveRect !== undefined) {
    let rawRect: CenteredBox;

    try {
      rawRect = boundaryDefinition.resolveRect(
        {
          visualRect,
          computeConnectionEnvelope: kind => getOrCreateConnectionEnvelope(kind, visual, state),
        },
        canonicalBoundary.params,
      );
    } catch (error) {
      if (isFatalProbeError(error) || isLayoutProbeRecoverableError(error)) throw error;

      const message = safeThrownDetail(error);
      throw createLayoutProbeRecoverableError(
        `Boundary '${canonicalBoundary.name}' failed to resolve its rect at ${formatPropertyPath(irPath ?? [])}: ${message}`,
        { cause: error, providerKey: `boundary:${canonicalBoundary.name}` },
      );
    }

    resolvedRect = guardProviderOutput(`Boundary '${canonicalBoundary.name}' resolveRect`, () =>
      snapshotBoundaryRect(canonicalBoundary.name, rawRect, irPath),
    );
  }

  return { definition: boundaryDefinition, rect: resolvedRect, params: canonicalBoundary.params };
};

/** 保留合法 undefined fallback，并校验 provider 实际返回的二维坐标 */
const snapshotOptionalProviderPosition = (
  owner: string | (() => string),
  value: Position | undefined,
): Position | undefined => (value === undefined ? undefined : snapshotProviderPosition(owner, value));

/** 取视觉 rect 外扩 margin 后的外边界 */
export const calculateOuterBoundaryRect = (layout: Pick<CompiledBoundaryGeometry, 'geometry'>): CenteredBox =>
  calculateExpandedBoundaryRect(layout.geometry.rect, layout.geometry.margin);

/** 连接面求值的可选绑定、外边距与诊断选项 */
export type BoundaryEvaluateOptions = {
  /** 显式指定的连接面配置；省略时使用节点默认连接面 */
  boundary?: IRBoundary;
  /** 是否在拟合后的连接面上应用节点 margin */
  applyMargin?: boolean;
  /** 已完成确定化的连接面绑定，避免重复查表 */
  canonicalBoundary?: CanonicalNodeBoundary;
  /** 连接面求值过程中的诊断回调 */
  warn?: (code: string, message: string) => void;
  /** 连接面缓存与路径归属状态 */
  state?: BoundaryState;
};

/** 还原仿射投影前的局部几何以进行精确连接面求值 */
const localBoundaryGeometryOf = (layout: CompiledBoundaryGeometry): CompiledBoundaryGeometry => {
  const projected = layout.geometry.projected!;
  return {
    shape: layout.shape,
    boundary: layout.boundary,
    geometry: { rect: projected.rect, margin: projected.margin },
  };
};

/** 选取已绑定的连接面配置并结合布局几何求值 */
const bindLayoutBoundary = (layout: CompiledBoundaryGeometry, options: BoundaryEvaluateOptions = {}) => {
  const { boundary, canonicalBoundary, warn, state } = options;
  const resolution: CanonicalNodeBoundary | undefined =
    canonicalBoundary ??
    (boundary === 'shape'
      ? {
          name: layout.shape.name,
          definition: layout.shape.definition,
          params: layout.shape.params,
          isShape: true,
        }
      : boundary === undefined ||
          (typeof boundary === 'string'
            ? boundary === layout.boundary.name
            : boundary.type === layout.boundary.name &&
              isJsonStructurallyEqual(boundary.params ?? {}, layout.boundary.params))
        ? layout.boundary
        : undefined);
  if (resolution === undefined) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `Boundary '${boundaryKey(boundary)}' was not resolved for shape '${layout.shape.name}'`,
    );
  }

  const boundState: BoundaryState = { ...state, warn: warn ?? state?.warn };
  const observer = readFallbackObserver(state);
  if (observer !== undefined) trackBoundaryFallbackKinds(boundState, observer);
  return bindBoundary(
    resolution,
    { definition: layout.shape.definition, rect: layout.geometry.rect, params: layout.shape.params },
    boundState,
  );
};

/** 取连接面在 toward 方向的附着点 */
export const evaluateBoundaryPoint = (
  layout: CompiledBoundaryGeometry,
  toward: Position,
  options: Omit<BoundaryEvaluateOptions, 'applyMargin'> = {},
): Position => {
  const projected = layout.geometry.projected;
  if (projected !== undefined && projected.transform.inverse !== null) {
    const localToward = inverseScopeTransform(toward, projected.transform);
    const localPoint = evaluateBoundaryPoint(localBoundaryGeometryOf(layout), localToward, options);
    return applyScopeTransform(localPoint, projected.transform);
  }

  const { definition, rect: boundaryRect, params } = bindLayoutBoundary(layout, options);
  const raw = definition.computeBoundaryPoint(
    calculateExpandedBoundaryRect(boundaryRect, layout.geometry.margin),
    toward,
    params,
  );
  return snapshotProviderPosition(() => `Boundary '${boundaryKey(options.boundary)}' boundaryPoint`, raw);
};

/** 注册项允许由调用方持有；仅优化未被替换的内置求交实现 */
const builtinRectanglePoint = rectangleShape.computeBoundaryPoint;

const clipBisectionIterations = 48;
const clipParameterSteps = 2 ** clipBisectionIterations;

/** 预测轴对齐直边矩形向同侧出界的正交线段交点；其余线段保持 provider 二分 */
const orthogonalRectangleExit = (
  bounds: CenteredBox,
  inside: Position,
  outside: Position,
  contains: (position: Position) => boolean,
): Position | undefined => {
  if (bounds.rotate || bounds.width / 2 <= DEFAULT_EPSILON || bounds.height / 2 <= DEFAULT_EPSILON) return undefined;
  const horizontal = inside[1] === outside[1];
  if (!horizontal && inside[0] !== outside[0]) return undefined;

  // 不绕过原二分在极大坐标下的中点溢出及其诊断
  const midpointLimit = Number.MAX_VALUE / 2;
  if (Math.max(Math.abs(inside[0]), Math.abs(outside[0]), Math.abs(inside[1]), Math.abs(outside[1])) > midpointLimit)
    return undefined;

  const axis = horizontal ? 0 : 1;
  const center = horizontal ? bounds.x : bounds.y;
  const half = (horizontal ? bounds.width : bounds.height) / 2;
  const tangentFraction = horizontal
    ? Math.abs(inside[1] - bounds.y) / (bounds.height / 2)
    : Math.abs(inside[0] - bounds.x) / (bounds.width / 2);
  const start = inside[axis] - center;
  const end = outside[axis] - center;
  // 起点与终点都朝向同一条边，远离中心和角点切换区；沿线段的内外判定单调
  if (
    Math.abs(start) < 1e-12 ||
    Math.abs(start) / half <= tangentFraction ||
    Math.abs(start) >= half ||
    Math.sign(start) !== Math.sign(end) ||
    Math.abs(end) <= half
  )
    return undefined;

  const fraction = (Math.sign(end) * half - start) / (end - start);
  const step = Math.floor(fraction * clipParameterSteps);
  if (!(step >= 0 && step < clipParameterSteps)) return undefined;
  const lower = lerp(inside, outside, step / clipParameterSteps);
  const upper = lerp(inside, outside, (step + 1) / clipParameterSteps);
  // 以原 provider 验证一个二分末级区间；舍入导致夹点不可靠时不采用预测
  return contains(lower) && !contains(upper) ? upper : undefined;
};

/** 沿折线移除起始连接面内的前缀，保留原线段上的出界交点 */
export const clipBoundaryPolyline = (
  layout: CompiledBoundaryGeometry,
  points: ReadonlyArray<Position>,
  options: Omit<BoundaryEvaluateOptions, 'applyMargin'> = {},
): Array<Position> => {
  const projected = layout.geometry.projected;
  if (projected !== undefined && projected.transform.inverse !== null) {
    const localPoints = points.map(p => inverseScopeTransform(p, projected.transform));
    return clipBoundaryPolyline(localBoundaryGeometryOf(layout), localPoints, options).map(p =>
      applyScopeTransform(p, projected.transform),
    );
  }

  const { boundary } = options;
  const { definition, rect: boundaryRect, params } = bindLayoutBoundary(layout, options);
  const outer = calculateExpandedBoundaryRect(boundaryRect, layout.geometry.margin);
  const center: Position = [outer.x, outer.y];
  let positionOwner: string | undefined;
  const boundaryOwner = () => (positionOwner ??= `Boundary '${boundaryKey(boundary)}' boundaryPoint`);
  const boundaryAt = (position: Position): Position =>
    snapshotProviderPosition(boundaryOwner, definition.computeBoundaryPoint(outer, position, params));
  const contains = (position: Position): boolean =>
    point.isEqual(position, center) || point.distance(center, position) <= point.distance(center, boundaryAt(position));

  for (let index = 0; index < points.length; index += 1) {
    const outside = points[index];
    if (contains(outside)) continue;
    if (index === 0) return [...points];
    if (point.isEqual(points[index - 1], center)) return [boundaryAt(outside), ...points.slice(index)];

    // 沿原线段求内外分界，避免改用中心射线后破坏正交方向
    let inside = points[index - 1];
    let edge = outside;
    if (
      definition === rectangleShape &&
      definition.computeBoundaryPoint === builtinRectanglePoint &&
      ('cornerRadius' in params ? params.cornerRadius === 0 : true)
    ) {
      const hit = orthogonalRectangleExit(outer, inside, outside, contains);
      if (hit !== undefined) return [hit, ...points.slice(index)];
    }
    for (let iteration = 0; iteration < clipBisectionIterations; iteration += 1) {
      const midpoint: Position = [(inside[0] + edge[0]) / 2, (inside[1] + edge[1]) / 2];
      if (contains(midpoint)) inside = midpoint;
      else edge = midpoint;
    }
    return [edge, ...points.slice(index)];
  }

  return [];
};

/** 取视觉形状的命名 anchor；标准 anchor 可选在 boundary 拟合后应用 margin */
export const evaluateNamedBoundaryAnchor = (
  layout: CompiledBoundaryGeometry,
  name: string,
  options: Omit<BoundaryEvaluateOptions, 'warn'> = {},
): Position => {
  const projected = layout.geometry.projected;
  if (projected !== undefined) {
    return applyScopeTransform(
      evaluateNamedBoundaryAnchor(localBoundaryGeometryOf(layout), name, options),
      projected.transform,
    );
  }

  const { boundary, applyMargin = false } = options;
  if (isAnchor(name)) {
    if (name === CenterAnchor.Center) {
      const own = snapshotOptionalProviderPosition(
        () => `Shape '${layout.shape.name}' anchor`,
        layout.shape.definition.resolveAnchor(layout.geometry.rect, CenterAnchor.Center, layout.shape.params),
      );
      return own ?? [layout.geometry.rect.x, layout.geometry.rect.y];
    }

    // 标准方位名优先使用视觉形状自身的锚点解析，未实现时回退到外接矩形
    if (boundary === 'shape') {
      const shapeRect = applyMargin
        ? calculateExpandedBoundaryRect(layout.geometry.rect, layout.geometry.margin)
        : layout.geometry.rect;
      const own = snapshotOptionalProviderPosition(
        () => `Shape '${layout.shape.name}' anchor`,
        layout.shape.definition.resolveAnchor(shapeRect, name, layout.shape.params),
      );
      return own ?? rect.anchor(shapeRect, name);
    }

    const { definition, rect: resolvedRect, params } = bindLayoutBoundary(layout, options);
    const anchorRect = applyMargin ? calculateExpandedBoundaryRect(resolvedRect, layout.geometry.margin) : resolvedRect;
    const raw = definition.resolveAnchor?.(anchorRect, name, params);
    return (
      snapshotOptionalProviderPosition(() => `Boundary '${boundaryKey(boundary)}' anchor`, raw) ??
      rect.anchor(anchorRect, name)
    );
  }

  // 形状专属命名锚点始终由视觉形状解析
  const p = snapshotOptionalProviderPosition(
    () => `Shape '${layout.shape.name}' anchor`,
    layout.shape.definition.resolveAnchor(layout.geometry.rect, name, layout.shape.params),
  );
  if (p === undefined) {
    throw new RetikzCoreError(RetikzCoreErrorCode.Compile, `Unknown anchor '${name}' for shape '${layout.shape.name}'`);
  }

  return p;
};

/** 取连接面在指定角度方向的边界点 */
export const evaluateAngleBoundaryPoint = (
  layout: CompiledBoundaryGeometry,
  angleDeg: number,
  options: Omit<BoundaryEvaluateOptions, 'warn'> = {},
): Position => {
  const projected = layout.geometry.projected;
  if (projected !== undefined) {
    return applyScopeTransform(
      evaluateAngleBoundaryPoint(localBoundaryGeometryOf(layout), angleDeg, options),
      projected.transform,
    );
  }

  const { boundary, applyMargin = false } = options;
  const rad = angleDeg * DEG_TO_RAD;
  const lx = Math.cos(rad);
  const ly = Math.sin(rad);
  const { definition, rect: resolvedRect, params } = bindLayoutBoundary(layout, options);
  const boundaryRect = applyMargin ? calculateExpandedBoundaryRect(resolvedRect, layout.geometry.margin) : resolvedRect;
  const rot = boundaryRect.rotate ?? 0;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  // 将局部方向向量旋转到世界坐标系
  const toward: Position = [boundaryRect.x + lx * cosR - ly * sinR, boundaryRect.y + lx * sinR + ly * cosR];
  const raw = definition.computeBoundaryPoint(boundaryRect, toward, params);

  return snapshotProviderPosition(() => `Boundary '${boundaryKey(boundary)}' boundaryPoint`, raw);
};

/** 角度字符串识别规则，与文本 target parser 保持一致 */
const ANGLE_RE = /^-?\d+(\.\d+)?$/;

/** 不经过 WeakMap 缓存解析命名或角度 anchor */
const evaluateNamedAnchor = (
  layout: CompiledBoundaryGeometry,
  anchorName: string,
  boundary: IRBoundary | undefined,
  canonicalBoundary?: CanonicalNodeBoundary,
  state?: BoundaryState,
): IRPosition => {
  if (ANGLE_RE.test(anchorName)) {
    return evaluateAngleBoundaryPoint(layout, Number(anchorName), {
      boundary,
      applyMargin: true,
      canonicalBoundary,
      state,
    });
  }

  return evaluateNamedBoundaryAnchor(layout, anchorName, {
    boundary,
    applyMargin: isAnchor(anchorName),
    canonicalBoundary,
    state,
  });
};

/** 不经过 WeakMap 缓存解析视觉 shape 的边上比例点 */
const calculateEdgePoint = (layout: CompiledBoundaryGeometry, side: Side, fraction: number): IRPosition => {
  const projected = layout.geometry.projected;
  if (projected !== undefined) {
    return applyScopeTransform(
      calculateEdgePoint(localBoundaryGeometryOf(layout), side, fraction),
      projected.transform,
    );
  }

  const { definition } = layout.shape;
  if (!definition.computeEdgePoint) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `shape '${layout.shape.name}' does not support side anchors ({ side, fraction })`,
    );
  }

  if (layout.geometry.rect.width === 0 && layout.geometry.rect.height === 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `{ side, fraction } is not meaningful on a zero-size target (shape '${layout.shape.name}')`,
    );
  }

  const raw = definition.computeEdgePoint(layout.geometry.rect, side, fraction, layout.shape.params);

  return snapshotProviderPosition(() => `Shape '${layout.shape.name}' edgePoint`, raw);
};

/**
 * 不经过 WeakMap 缓存解析完整 anchor 引用
 * @description 供仍会整体平移的 provisional layout 使用，避免缓存平移前坐标
 */
export const evaluateAnchorReference = (
  layout: CompiledBoundaryGeometry,
  anchor: IRAnchorRef,
  boundary?: IRBoundary,
  canonicalBoundary?: CanonicalNodeBoundary,
  state?: BoundaryState,
): IRPosition => {
  if (typeof anchor === 'number')
    return evaluateAngleBoundaryPoint(layout, anchor, { boundary, applyMargin: true, canonicalBoundary, state });
  if (typeof anchor === 'string') return evaluateNamedAnchor(layout, anchor, boundary, canonicalBoundary, state);
  return calculateEdgePoint(layout, anchor.side, anchor.fraction);
};
