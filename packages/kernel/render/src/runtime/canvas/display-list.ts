import type { ScenePrimitive } from '@retikz/core';
import { calculatePathBounds, calculateSceneEllipseBounds, calculateSceneTextBounds } from '@retikz/core';
import { mergeBoundsRects } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';
import type { SceneCommit, SceneIdentity } from '@retikz/reconciler';

import { SceneIdentityMap } from '../_shared';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from '../_shared';

/** Canvas 局部重绘使用的 Scene 坐标包围盒 */
export type CanvasBounds = Readonly<BoundsRect>;

/** 顶层稳定图元及其保守绘制范围 */
export type CanvasDisplayItem = Readonly<{
  /** 顶层图元的稳定场景身份 */
  identity: SceneIdentity;
  /** 当前修订中的顶层图元 */
  primitive: ScenePrimitive;
  /** 覆盖描边、投影与变换的保守脏区边界 */
  bounds: CanvasBounds;
}>;

/** 纯 update patch 不改变顶层项身份与顺序，按 display list 数组复用身份索引避免每次 O(N) 重建 */
const displayListIndexCache = new WeakMap<ReadonlyArray<CanvasDisplayItem>, SceneIdentityMap<number>>();

const expandBounds = (bounds: CanvasBounds, amount: number): CanvasBounds => ({
  x: bounds.x - amount,
  y: bounds.y - amount,
  width: bounds.width + amount * 2,
  height: bounds.height + amount * 2,
});

/** 计算可安全局部重绘的保守墨水边界，无法安全证明时返回 `undefined` 以回退全量重绘 */
const primitiveBounds = (primitive: ScenePrimitive): CanvasBounds | undefined => {
  const candidate = primitive as ScenePrimitive & Readonly<Record<string, unknown>>;
  if (
    Reflect.get(candidate, 'shadow') !== undefined ||
    Reflect.get(candidate, 'clipRef') !== undefined ||
    Reflect.get(candidate, 'arrowStart') !== undefined ||
    Reflect.get(candidate, 'arrowEnd') !== undefined ||
    (primitive.animations?.length ?? 0) > 0
  ) {
    return undefined;
  }

  if (primitive.type === 'group') {
    if ((primitive.transforms?.length ?? 0) > 0) return undefined;

    let bounds: CanvasBounds | undefined;

    for (const child of primitive.children) {
      const childBounds = primitiveBounds(child);
      if (childBounds === undefined) return undefined;
      bounds = mergeBoundsRects(bounds, childBounds);
    }

    return bounds;
  }

  let bounds: CanvasBounds;

  switch (primitive.type) {
    case 'rect':
      bounds = { x: primitive.x, y: primitive.y, width: primitive.width, height: primitive.height };
      break;
    case 'ellipse':
      if (primitive.rotate !== undefined && primitive.rotate !== 0) return undefined;
      bounds = calculateSceneEllipseBounds(primitive, { ignoreRotate: true });
      break;
    case 'text':
      bounds = expandBounds(calculateSceneTextBounds(primitive), primitive.fontSize);
      break;
    case 'path': {
      const path = calculatePathBounds(primitive.commands);
      if (!path) return undefined;
      bounds = path;
      break;
    }
  }

  const hasVisibleStroke =
    primitive.type !== 'text' &&
    primitive.stroke !== undefined &&
    primitive.stroke !== 'none' &&
    primitive.strokeOpacity !== 0;
  const effectiveStrokeWidth = hasVisibleStroke
    ? primitive.strokeWidth === undefined
      ? 1
      : Number.isFinite(primitive.strokeWidth) && primitive.strokeWidth > 0
        ? primitive.strokeWidth
        : 0
    : 0;
  const strokeExpansion =
    effectiveStrokeWidth > 0 ? (primitive.type === 'path' ? effectiveStrokeWidth * 5 : effectiveStrokeWidth) : 0;

  return expandBounds(bounds, strokeExpansion);
};

/** 按属性路径顺序建立顶层显示列表，不依赖拓扑数组排列 */
export const buildDisplayList = (snapshot: SceneRuntimeSnapshot): ReadonlyArray<CanvasDisplayItem> | undefined => {
  if (
    snapshot.scene.resources.paints.length > 0 ||
    snapshot.scene.resources.clips.length > 0 ||
    snapshot.scene.animations.length > 0
  )
    return undefined;

  const topologyByIndex = new Map(
    snapshot.topology.flatMap(node =>
      node.primitivePath.length === 2 ? ([[node.primitivePath[1], node]] as const) : [],
    ),
  );
  if (topologyByIndex.size !== snapshot.scene.primitives.length) return undefined;

  const items: Array<CanvasDisplayItem> = [];

  for (let index = 0; index < snapshot.scene.primitives.length; index += 1) {
    const primitive = snapshot.scene.primitives[index];
    const node = topologyByIndex.get(index);
    const bounds = primitiveBounds(primitive);
    if (node === undefined || bounds === undefined) return undefined;

    items.push(Object.freeze({ identity: node.identity, primitive, bounds }));
  }

  return Object.freeze(items);
};

/** 将仅包含顶层更新的补丁转换为候选显示列表与新旧脏区并集 */
export const prepareDisplayListUpdate = (
  current: ReadonlyArray<CanvasDisplayItem> | undefined,
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
  rootOf: PreparedSceneFrame['rootOf'],
): Readonly<{ items: ReadonlyArray<CanvasDisplayItem>; dirty: CanvasBounds }> | undefined => {
  if (current === undefined || patch === undefined || patch.root !== undefined || patch.patches.length === 0)
    return undefined;
  if (!patch.patches.every(outputPatch => outputPatch.kind === 'update')) return undefined;

  let byIdentity = displayListIndexCache.get(current);
  if (byIdentity === undefined) {
    byIdentity = new SceneIdentityMap(current.map((item, index) => [item.identity, index] as const));
    displayListIndexCache.set(current, byIdentity);
  }
  const candidate = [...current];
  let dirty: CanvasBounds | undefined;

  for (const outputPatch of patch.patches) {
    const { binding, primitive } = rootOf(outputPatch.identity);
    const index = byIdentity.get(binding.identity);
    const bounds = primitiveBounds(primitive);
    if (index === undefined || bounds === undefined) return undefined;

    const previous = candidate[index];
    candidate[index] = Object.freeze({
      identity: binding.identity,
      primitive,
      bounds,
    });
    dirty = mergeBoundsRects(dirty, previous.bounds, bounds);
  }

  if (dirty === undefined) return undefined;
  const frozenCandidate = Object.freeze(candidate);
  displayListIndexCache.set(frozenCandidate, byIdentity);
  return Object.freeze({ items: frozenCandidate, dirty });
};
