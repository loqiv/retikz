import type { PaintValue, ScenePrimitive } from '@retikz/core';
import { calculatePathBounds, calculateSceneEllipseBounds, calculateSceneTextBounds } from '@retikz/core';
import { mergeBoundsRects } from '@retikz/math';
import type { BoundsRect } from '@retikz/math';
import type { SceneCommit, SceneIdentity, SceneOccurrence } from '@retikz/reconciler';

import { SceneIdentityMap } from '../../../_runtime';
import type { PreparedSceneFrame, SceneRuntimeSnapshot } from '../../../_runtime';

/** 纯 update patch 不改变顶层项身份与顺序，按 display list 数组复用身份索引避免每次 O(N) 重建 */
const displayListIndexCache = new WeakMap<ReadonlyArray<CanvasDisplayItem>, SceneIdentityMap<number>>();

/** 顶层稳定图元及其保守绘制范围 */
export type CanvasDisplayItem = Readonly<{
  /** 顶层图元的稳定场景身份 */
  identity: SceneIdentity;
  /** 当前修订中的顶层图元 */
  primitive: ScenePrimitive;
  /** 覆盖描边与文本余量的保守脏区边界（含阴影、资源引用、裁剪、箭头、变换或动画的图元会回退全量重绘） */
  bounds: BoundsRect;
}>;

type CanvasDisplayListUpdate = {
  items: ReadonlyArray<CanvasDisplayItem>;
  dirty: BoundsRect;
};

type UpdatedRootEntry = {
  identity: SceneIdentity;
  primitive: ScenePrimitive;
};

const isPaintResourceRef = (paint: PaintValue | undefined): boolean =>
  typeof paint === 'object' && paint.kind === 'resourceRef';

const expandBounds = (bounds: BoundsRect, amount: number): BoundsRect => ({
  x: bounds.x - amount,
  y: bounds.y - amount,
  width: bounds.width + amount * 2,
  height: bounds.height + amount * 2,
});

/** 计算可安全局部重绘的保守墨水边界，无法安全证明时返回 `undefined` 以回退全量重绘 */
const calculatePrimitiveBounds = (primitive: ScenePrimitive): BoundsRect | undefined => {
  if ((primitive.animations?.length ?? 0) > 0) return undefined;

  if (primitive.type === 'group') {
    if (primitive.clipRef !== undefined || (primitive.transforms?.length ?? 0) > 0) return undefined;

    let bounds: BoundsRect | undefined;

    for (const child of primitive.children) {
      const childBounds = calculatePrimitiveBounds(child);
      if (childBounds === undefined) return undefined;
      bounds = mergeBoundsRects(bounds, childBounds);
    }

    return bounds;
  }

  if (
    primitive.type !== 'text' &&
    (primitive.shadow !== undefined || isPaintResourceRef(primitive.fill) || isPaintResourceRef(primitive.stroke))
  ) {
    return undefined;
  }
  if (primitive.type === 'path' && (primitive.arrowStart !== undefined || primitive.arrowEnd !== undefined)) {
    return undefined;
  }

  let bounds: BoundsRect;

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

/** 按属性路径顺序建立顶层显示列表，先校验图元边界再按需展开拓扑，不依赖拓扑数组排列 */
export const buildDisplayList = (snapshot: SceneRuntimeSnapshot): ReadonlyArray<CanvasDisplayItem> | undefined => {
  if (
    snapshot.scene.resources.paints.length > 0 ||
    snapshot.scene.resources.clips.length > 0 ||
    snapshot.scene.animations.length > 0
  ) {
    return undefined;
  }

  const primitives = snapshot.scene.primitives;
  const boundsList = new Array<BoundsRect>(primitives.length);
  for (let index = 0; index < primitives.length; index += 1) {
    const bounds = calculatePrimitiveBounds(primitives[index]);
    if (bounds === undefined) return undefined;
    boundsList[index] = bounds;
  }

  const topologyByIndex = new Map<number, SceneOccurrence>();
  for (const node of snapshot.topology) {
    if (node.primitivePath.length === 2 && typeof node.primitivePath[1] === 'number') {
      topologyByIndex.set(node.primitivePath[1], node);
    }
  }
  if (topologyByIndex.size !== primitives.length) return undefined;

  const items = new Array<CanvasDisplayItem>(primitives.length);
  for (let index = 0; index < primitives.length; index += 1) {
    const node = topologyByIndex.get(index);
    if (node === undefined) return undefined;
    items[index] = { identity: node.identity, primitive: primitives[index], bounds: boundsList[index] };
  }

  return items;
};

/** 将仅包含更新的补丁按所属顶层图元归并后转换为候选显示列表与新旧脏区并集（支持嵌套子图元更新） */
export const prepareDisplayListUpdate = (
  current: ReadonlyArray<CanvasDisplayItem> | undefined,
  patch: Extract<SceneCommit, { kind: 'patch' }> | undefined,
  rootOf: PreparedSceneFrame['rootOf'],
): CanvasDisplayListUpdate | undefined => {
  if (current === undefined || patch === undefined || patch.root !== undefined || patch.patches.length === 0) {
    return undefined;
  }
  if (!patch.patches.every(outputPatch => outputPatch.kind === 'update')) return undefined;

  let byIdentity = displayListIndexCache.get(current);
  if (byIdentity === undefined) {
    byIdentity = new SceneIdentityMap(current.map((item, index) => [item.identity, index] as const));
    displayListIndexCache.set(current, byIdentity);
  }

  // 多个子补丁命中同一顶层图元时先按顶层下标去重，避免重复计算同一棵子树的保守边界
  const updatedRoots = new Map<number, UpdatedRootEntry>();
  for (const outputPatch of patch.patches) {
    const { binding, primitive } = rootOf(outputPatch.identity);
    const index = byIdentity.get(binding.identity);
    if (index === undefined) return undefined;
    updatedRoots.set(index, { identity: binding.identity, primitive });
  }

  const candidate = [...current];
  let dirty: BoundsRect | undefined;

  for (const [index, { identity, primitive }] of updatedRoots) {
    const bounds = calculatePrimitiveBounds(primitive);
    if (bounds === undefined) return undefined;

    const previous = candidate[index];
    candidate[index] = { identity, primitive, bounds };
    dirty = mergeBoundsRects(dirty, previous.bounds, bounds);
  }

  if (dirty === undefined) return undefined;
  displayListIndexCache.set(candidate, byIdentity);
  return { items: candidate, dirty };
};
