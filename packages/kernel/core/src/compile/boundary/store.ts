import type { Position } from '@retikz/math';

import type { ConnectionEnvelopeKind } from '../../contract';
import type { CanonicalNodeShape } from '../../resolve';
import { boundaryKey } from '../../resolve';
import { emitBoundaryTightFallbackWarning, evaluateAnchorReference, trackBoundaryFallbackKinds } from './layout';
import type { BoundaryState, BoundaryStore, CompiledBoundaryGeometry } from './types';

type CachedAnchorEntry = Readonly<{
  position: Position;
  fallbackKinds?: ReadonlyArray<ConnectionEnvelopeKind>;
}>;

/** 为一次编译创建独立的连接面状态、锚点缓存与诊断容器 */
export const createBoundaryStore = (): BoundaryStore => {
  // 本次编译按形状绑定共享的包络缓存与已派发诊断
  const stateMap = new WeakMap<CanonicalNodeShape, BoundaryState>();
  // 本次编译按最终几何身份缓存锚点及是否触发回退；投影后的新几何独立求值
  const anchorCache = new WeakMap<CompiledBoundaryGeometry, Map<string, CachedAnchorEntry>>();

  const getOrCreateState: BoundaryStore['getOrCreateState'] = shape => {
    let state = stateMap.get(shape);
    if (state === undefined) {
      state = { connectionEnvelopeCache: new Map(), connectionEnvelopeWarnings: new Set() };
      stateMap.set(shape, state);
    }
    return state;
  };

  const mergeStateWithContext = (
    shape: CanonicalNodeShape,
    context?: Pick<BoundaryState, 'warn' | 'irPath'>,
  ): BoundaryState => {
    const state = getOrCreateState(shape);
    return {
      ...state,
      ...(context?.warn === undefined ? {} : { warn: context.warn }),
      ...(context?.irPath === undefined ? {} : { irPath: context.irPath }),
    };
  };

  const getOrCreateAnchor: BoundaryStore['getOrCreateAnchor'] = (
    layout,
    anchor,
    boundary,
    canonicalBoundary,
    context,
  ) => {
    let geometryCache = anchorCache.get(layout);
    if (geometryCache === undefined) {
      geometryCache = new Map();
      anchorCache.set(layout, geometryCache);
    }

    const key =
      typeof anchor === 'object'
        ? `e:${anchor.side}:${Object.is(anchor.fraction, -0) ? '-0' : anchor.fraction}`
        : `${boundaryKey(boundary)}|${typeof anchor === 'number' ? `n:${Object.is(anchor, -0) ? '-0' : anchor}` : `s:${anchor}`}`;
    const cached = geometryCache.get(key);
    if (cached !== undefined) {
      if (cached.fallbackKinds !== undefined) {
        const mergedState = mergeStateWithContext(layout.shape, context);
        for (const kind of cached.fallbackKinds) {
          emitBoundaryTightFallbackWarning(layout.shape.name, kind, mergedState);
        }
      }
      return cached.position;
    }

    const mergedState = mergeStateWithContext(layout.shape, context);
    const fallbackKinds = new Set<ConnectionEnvelopeKind>();
    trackBoundaryFallbackKinds(mergedState, fallbackKinds);
    const position = evaluateAnchorReference(layout, anchor, boundary, canonicalBoundary, mergedState);
    geometryCache.set(key, {
      position,
      ...(fallbackKinds.size === 0 ? {} : { fallbackKinds: [...fallbackKinds] }),
    });
    return position;
  };

  return { getOrCreateState, getOrCreateAnchor };
};
