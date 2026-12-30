import type { PropertyPath } from '@retikz/foundation';
import { formatPropertyPath, isJsonStructurallyEqual } from '@retikz/foundation';
import type { CenteredBox, Position } from '@retikz/math';

import type { BoundaryDefinition, ConnectionEnvelope, ConnectionEnvelopeKind } from '../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../error';
import type { CanonicalNodeBoundary } from '../../resolve';
import {
  boundaryKey,
  createContractViolationError,
  createLayoutProbeRecoverableError,
  guardProviderOutput,
  isFatalProbeError,
  isLayoutProbeRecoverableError,
  safeThrownDetail,
} from '../../resolve';
import type { IRBoundary } from '../../schemas';
import { boundsConnectionEnvelope } from '../../shared';
import { BuiltinCompileWarningCode, snapshotProviderPosition } from '../_shared';
import { calculateExpandedBoundaryRect } from './projection';
import type { BoundaryResolution, BoundaryState, BoundaryVisualResolution, CompiledBoundaryGeometry } from './types';

/** 挂载在已缓存包络对象上的不可枚举回退标记，生命周期严格绑定缓存项本身 */
const BOUNDARY_FALLBACK_ENVELOPE = Symbol('boundaryFallbackEnvelope');

/** 挂载在单次求值局部状态上的不可枚举回退种类收集器，避免模块级可变状态 */
const BOUNDARY_FALLBACK_OBSERVER = Symbol('boundaryFallbackObserver');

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

const readFallbackObserver = (state: BoundaryState | undefined): Set<ConnectionEnvelopeKind> | undefined =>
  state === undefined
    ? undefined
    : (Reflect.get(state, BOUNDARY_FALLBACK_OBSERVER) as Set<ConnectionEnvelopeKind> | undefined);

/** 解析并缓存视觉 shape 对规则连接面的安全包络矩形 */
const getOrCreateConnectionEnvelope = (
  kind: ConnectionEnvelopeKind,
  visual: BoundaryVisualResolution,
  state: BoundaryState,
) => {
  const { definition, rect: visualRect, params } = visual;
  const { connectionEnvelopeCache, irPath } = state;
  const observer = readFallbackObserver(state);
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

/** 保留合法 undefined fallback，并校验 provider 实际返回的二维坐标 */
export const snapshotOptionalProviderPosition = (
  owner: string | (() => string),
  value: Position | undefined,
): Position | undefined => (value === undefined ? undefined : snapshotProviderPosition(owner, value));

/** 取视觉 rect 外扩 margin 后的外边界 */
export const calculateOuterBoundaryRect = (layout: Pick<CompiledBoundaryGeometry, 'geometry'>): CenteredBox =>
  calculateExpandedBoundaryRect(layout.geometry.rect, layout.geometry.margin);

/** 还原仿射投影前的局部几何以进行精确连接面求值 */
export const localBoundaryGeometryOf = (layout: CompiledBoundaryGeometry): CompiledBoundaryGeometry => {
  const projected = layout.geometry.projected!;
  return {
    shape: layout.shape,
    boundary: layout.boundary,
    geometry: { rect: projected.rect, margin: projected.margin },
  };
};

/** 选取已绑定的连接面配置并结合布局几何求值 */
export const bindLayoutBoundary = (layout: CompiledBoundaryGeometry, options: BoundaryEvaluateOptions = {}) => {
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
      {
        details: {
          shape: layout.shape.name,
          boundary: boundaryKey(boundary),
          ...(state?.irPath === undefined ? {} : { irPath: state.irPath }),
        },
      },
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
