import type { CenteredBox, Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, lerp, point } from '@retikz/math';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import { rectangleShape } from '../../providers';
import type { CanonicalNodeBoundary } from '../../resolve';
import { boundaryKey } from '../../resolve';
import type { IRAnchorRef, IRBoundary, IRPosition } from '../../schemas';
import type { Side } from '../../shared';
import { CenterAnchor, isAnchor, rect } from '../../shared';
import { applyScopeTransform, inverseScopeTransform, snapshotProviderPosition } from '../_shared';
import {
  bindLayoutBoundary,
  calculateOuterBoundaryRect,
  emitBoundaryTightFallbackWarning,
  localBoundaryGeometryOf,
  snapshotOptionalProviderPosition,
  trackBoundaryFallbackKinds,
} from './bind';
import type { BoundaryEvaluateOptions } from './bind';
import { calculateExpandedBoundaryRect } from './projection';
import type { BoundaryState, CompiledBoundaryGeometry } from './types';

/** 注册项允许由调用方持有；仅优化未被替换的内置求交实现 */
const builtinRectanglePoint = rectangleShape.computeBoundaryPoint;

const clipBisectionIterations = 48;

const clipParameterSteps = 2 ** clipBisectionIterations;

/** 角度字符串识别规则，与文本 target parser 保持一致 */
const ANGLE_RE = /^-?\d+(\.\d+)?$/;

export type { BoundaryEvaluateOptions };
export { calculateOuterBoundaryRect, emitBoundaryTightFallbackWarning, trackBoundaryFallbackKinds };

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
  return contains(lower) && !contains(upper) ? upper : undefined;
};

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
const calculateEdgePoint = (
  layout: CompiledBoundaryGeometry,
  side: Side,
  fraction: number,
  state?: BoundaryState,
): IRPosition => {
  const projected = layout.geometry.projected;
  if (projected !== undefined) {
    return applyScopeTransform(
      calculateEdgePoint(localBoundaryGeometryOf(layout), side, fraction, state),
      projected.transform,
    );
  }

  const { definition } = layout.shape;
  if (!definition.computeEdgePoint) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `shape '${layout.shape.name}' does not support side anchors ({ side, fraction })`,
      {
        details: {
          shape: layout.shape.name,
          anchor: { side, fraction },
          ...(state?.irPath === undefined ? {} : { irPath: state.irPath }),
        },
      },
    );
  }

  if (layout.geometry.rect.width === 0 && layout.geometry.rect.height === 0) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `{ side, fraction } is not meaningful on a zero-size target (shape '${layout.shape.name}')`,
      {
        details: {
          shape: layout.shape.name,
          anchor: { side, fraction },
          ...(state?.irPath === undefined ? {} : { irPath: state.irPath }),
        },
      },
    );
  }

  const raw = definition.computeEdgePoint(layout.geometry.rect, side, fraction, layout.shape.params);

  return snapshotProviderPosition(() => `Shape '${layout.shape.name}' edgePoint`, raw);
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

  const p = snapshotOptionalProviderPosition(
    () => `Shape '${layout.shape.name}' anchor`,
    layout.shape.definition.resolveAnchor(layout.geometry.rect, name, layout.shape.params),
  );
  if (p === undefined) {
    throw new RetikzCoreError(
      RetikzCoreErrorCode.Compile,
      `Unknown anchor '${name}' for shape '${layout.shape.name}'`,
      {
        details: {
          shape: layout.shape.name,
          anchor: name,
          ...(options.state?.irPath === undefined ? {} : { irPath: options.state.irPath }),
        },
      },
    );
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

  const toward: Position = [boundaryRect.x + lx * cosR - ly * sinR, boundaryRect.y + lx * sinR + ly * cosR];
  const raw = definition.computeBoundaryPoint(boundaryRect, toward, params);

  return snapshotProviderPosition(() => `Boundary '${boundaryKey(boundary)}' boundaryPoint`, raw);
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
  return calculateEdgePoint(layout, anchor.side, anchor.fraction, state);
};
