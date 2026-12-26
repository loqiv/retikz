import type { AxisAlignedBounds, BoundsRect } from '@retikz/math';
import { boundsOf, boundsToRect, expandBounds } from '@retikz/math';

import type { CanonicalDropShadow, Transform } from '../../contract';
import type { IRPosition } from '../../schemas';
import { applyTransformChain } from '../_shared';

/**
 * 将边界矩形四个字段中的 `-0` 规范化为 `0`
 * @param bounds 待规范化的边界矩形
 * @returns 无负零的新边界矩形
 */
export const canonicalizeBoundsRect = (bounds: BoundsRect): BoundsRect => ({
  x: Object.is(bounds.x, -0) ? 0 : bounds.x,
  y: Object.is(bounds.y, -0) ? 0 : bounds.y,
  width: Object.is(bounds.width, -0) ? 0 : bounds.width,
  height: Object.is(bounds.height, -0) ? 0 : bounds.height,
});

/**
 * 计算阴影外溢后的轴对齐边界
 * @description 当 `shadow` 为 `undefined` 时原样返回 `bounds`；否则按 `blur` 与 `offsetX` / `offsetY` 方向外扩对应四边
 * @param bounds 待外扩的轴对齐边界
 * @param shadow 可选的规范投影参数
 * @returns 外扩后的轴对齐边界；无阴影时返回原引用
 */
export const expandBoundsForShadow = (
  bounds: AxisAlignedBounds,
  shadow: CanonicalDropShadow | undefined,
): AxisAlignedBounds => {
  if (shadow === undefined) return bounds;

  const dx = shadow.offsetX;
  const dy = shadow.offsetY;
  const blur = shadow.blur ?? 0;

  return expandBounds(bounds, {
    left: blur + Math.max(0, -dx),
    right: blur + Math.max(0, dx),
    top: blur + Math.max(0, -dy),
    bottom: blur + Math.max(0, dy),
  });
};

/**
 * 将几何边界点及其阴影外溢范围合并到当前自动布局边界中
 * @param current 当前已累计的边界；无历史边界时传 `undefined`
 * @param boundsPoints 新增图元的边界贡献点
 * @param canon 可选的已解析阴影配置
 * @returns 合并后的轴对齐边界；无有效贡献点时原样返回 `current`
 */
export const mergeLayoutBounds = (
  current: AxisAlignedBounds | undefined,
  boundsPoints: ReadonlyArray<IRPosition>,
  canon?: CanonicalDropShadow,
): AxisAlignedBounds | undefined => {
  const bounds = boundsOf(boundsPoints);
  if (bounds === undefined) return current;

  // ⚡只修改本次计算创建的边界，省去每项合并的额外副本及 rest 参数数组
  const expanded = expandBoundsForShadow(bounds, canon);
  if (current !== undefined) {
    expanded.minX = Math.min(current.minX, expanded.minX);
    expanded.minY = Math.min(current.minY, expanded.minY);
    expanded.maxX = Math.max(current.maxX, expanded.maxX);
    expanded.maxY = Math.max(current.maxY, expanded.maxY);
  }
  return expanded;
};

/** 将分配矩形转换为四角贡献点 */
export const allocationPointsOf = (bounds: BoundsRect): Array<IRPosition> => [
  [bounds.x, bounds.y],
  [bounds.x + bounds.width, bounds.y],
  [bounds.x, bounds.y + bounds.height],
  [bounds.x + bounds.width, bounds.y + bounds.height],
];

/** 从贡献点计算轴对齐矩形，无点时不贡献边界 */
const calculatePointBounds = (points: ReadonlyArray<IRPosition>): BoundsRect | undefined => {
  const bounds = boundsOf(points);
  return bounds === undefined ? undefined : boundsToRect(bounds);
};

/** 投影矩形四角并重新计算轴对齐边界 */
export const projectBoundsRect = (rect: BoundsRect, transforms: ReadonlyArray<Transform>): BoundsRect | undefined =>
  calculatePointBounds([
    applyTransformChain([rect.x, rect.y], transforms),
    applyTransformChain([rect.x + rect.width, rect.y], transforms),
    applyTransformChain([rect.x + rect.width, rect.y + rect.height], transforms),
    applyTransformChain([rect.x, rect.y + rect.height], transforms),
  ]);
