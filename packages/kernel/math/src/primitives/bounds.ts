import type { Position } from './point';

/** 轴对齐外接范围 */
export type AxisAlignedBounds = {
  /** 最小 x 坐标 */
  minX: number;
  /** 最小 y 坐标 */
  minY: number;
  /** 最大 x 坐标 */
  maxX: number;
  /** 最大 y 坐标 */
  maxY: number;
};

/** 左上角 + 尺寸表示的轴对齐外接矩形 */
export type BoundsRect = {
  /** 左上角 x 坐标 */
  x: number;
  /** 左上角 y 坐标 */
  y: number;
  /** 矩形宽度 */
  width: number;
  /** 矩形高度 */
  height: number;
};

/** 轴对齐外接范围半轴 */
export type BoundsHalfAxes = {
  /** x 方向半宽 */
  halfWidth: number;
  /** y 方向半高 */
  halfHeight: number;
};

/** 轴对齐外接范围外扩量 */
export type BoundsInsets = {
  /** 向左外扩距离 */
  left: number;
  /** 向右外扩距离 */
  right: number;
  /** 向上外扩距离 */
  top: number;
  /** 向下外扩距离 */
  bottom: number;
};

/**
 * 点集的轴对齐外接范围
 * @description 输入为空时返回 undefined；调用方按自身语义决定兜底、报错或忽略
 * @param points 待计算的二维点集
 * @returns 点集外接范围；空集返回 undefined
 */
export const boundsOf = (points: ReadonlyArray<Position>): AxisAlignedBounds | undefined => {
  if (points.length === 0) return undefined;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  return { maxX, maxY, minX, minY };
};

/**
 * 合并任意数量的轴对齐外接范围
 * @param bounds 待合并的范围，忽略 undefined
 * @returns 新建的合并范围；没有有效范围时返回 undefined
 */
export const mergeBounds = (...bounds: Array<AxisAlignedBounds | undefined>): AxisAlignedBounds | undefined => {
  let merged: AxisAlignedBounds | undefined;
  for (const current of bounds) {
    if (current === undefined) continue;
    if (merged === undefined) {
      merged = { ...current };
    } else {
      merged.minX = Math.min(merged.minX, current.minX);
      merged.minY = Math.min(merged.minY, current.minY);
      merged.maxX = Math.max(merged.maxX, current.maxX);
      merged.maxY = Math.max(merged.maxY, current.maxY);
    }
  }
  return merged;
};

/**
 * 将最小/最大坐标形式的外接范围转换为左上角加宽高矩形
 * @param bounds 轴对齐外接范围
 * @returns 等价的矩形表示
 */
export const boundsToRect = ({ maxX, maxY, minX, minY }: AxisAlignedBounds): BoundsRect => ({
  x: minX,
  y: minY,
  width: maxX - minX,
  height: maxY - minY,
});

/**
 * 将左上角加宽高矩形转换为最小/最大坐标形式的外接范围
 * @param rect 矩形位置与宽高
 * @returns 等价的轴对齐外接范围
 */
export const rectToBounds = ({ height, width, x, y }: BoundsRect): AxisAlignedBounds => ({
  minX: x,
  minY: y,
  maxX: x + width,
  maxY: y + height,
});

/**
 * 判断外接矩形的坐标与尺寸是否均为有限数
 * @param rect 矩形位置与宽高
 * @returns 四个字段均为有限数时返回 `true`
 */
export const isFiniteBoundsRect = ({ height, width, x, y }: BoundsRect): boolean =>
  Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(width) && Number.isFinite(height);

/**
 * 判断外接矩形是否为有限数且宽高均严格大于 0
 * @param rect 矩形位置与宽高
 * @returns 坐标与尺寸均为有限数且 `width > 0 && height > 0` 时返回 `true`
 */
export const isPositiveBoundsRect = (rect: BoundsRect): boolean =>
  isFiniteBoundsRect(rect) && rect.width > 0 && rect.height > 0;

/**
 * 计算轴对齐外接范围的中心坐标
 * @param bounds 轴对齐外接范围
 * @returns 外接范围的中心坐标
 */
export const centerOfBounds = ({ maxX, maxY, minX, minY }: AxisAlignedBounds): Position => [
  minX / 2 + maxX / 2,
  minY / 2 + maxY / 2,
];

/**
 * 计算轴对齐外接范围的半宽与半高
 * @param bounds 轴对齐外接范围
 * @returns 半宽与半高对象
 */
export const halfAxesOfBounds = ({ maxX, maxY, minX, minY }: AxisAlignedBounds): BoundsHalfAxes => ({
  halfWidth: maxX / 2 - minX / 2,
  halfHeight: maxY / 2 - minY / 2,
});

/**
 * 按四边外扩轴对齐外接范围
 * @param bounds 轴对齐外接范围
 * @param insets 各边外扩距离；负值表示向内收缩
 * @returns 外扩后的新外接范围
 */
export const expandBounds = (
  { maxX, maxY, minX, minY }: AxisAlignedBounds,
  { bottom, left, right, top }: BoundsInsets,
): AxisAlignedBounds => ({
  minX: minX - left,
  minY: minY - top,
  maxX: maxX + right,
  maxY: maxY + bottom,
});

/**
 * 返回轴对齐外接范围的四个角点
 * @param bounds 轴对齐外接范围
 * @returns 依次为左上、右上、左下、右下四个角点
 */
export const cornersOfBounds = ({ maxX, maxY, minX, minY }: AxisAlignedBounds): Array<Position> => [
  [minX, minY],
  [maxX, minY],
  [minX, maxY],
  [maxX, maxY],
];

/**
 * 合并任意数量的外接矩形，返回覆盖全部矩形的最小轴对齐矩形
 * @param rects 待合并的外接矩形，忽略 `undefined`
 * @returns 新建的合并矩形；没有有效矩形时返回 `undefined`
 */
export const mergeBoundsRects = (...rects: Array<BoundsRect | undefined>): BoundsRect | undefined => {
  let minX = 0;
  let minY = 0;
  let maxX = 0;
  let maxY = 0;
  let single: BoundsRect | undefined;
  let count = 0;

  for (const current of rects) {
    if (current === undefined) continue;

    if (count === 0) {
      single = current;
      minX = current.x;
      minY = current.y;
      maxX = current.x + current.width;
      maxY = current.y + current.height;
    } else {
      minX = Math.min(minX, current.x);
      minY = Math.min(minY, current.y);
      maxX = Math.max(maxX, current.x + current.width);
      maxY = Math.max(maxY, current.y + current.height);
    }

    count += 1;
  }

  if (count === 0) return undefined;
  if (count === 1 && single !== undefined) return { ...single };

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

/**
 * 判断两个轴对齐外接矩形是否相交（含边界接触）
 * @description 调用方须保证输入矩形的宽高非负；边界重合时返回 `true`
 * @param left 第一个外接矩形
 * @param right 第二个外接矩形
 * @returns 两矩形在水平和垂直区间均重叠时返回 `true`，否则返回 `false`
 */
export const boundsRectsIntersect = (left: BoundsRect, right: BoundsRect): boolean =>
  left.x <= right.x + right.width &&
  left.x + left.width >= right.x &&
  left.y <= right.y + right.height &&
  left.y + left.height >= right.y;

/**
 * 计算两个轴对齐外接矩形的交集矩形
 * @description 调用方须保证输入矩形的宽高非负；仅边或角接触时返回宽或高为 `0` 的退化矩形，不相交时返回 `undefined`
 * @param left 第一个外接矩形
 * @param right 第二个外接矩形
 * @returns 新建的交集外接矩形；两矩形无重叠时返回 `undefined`
 */
export const intersectBoundsRects = (left: BoundsRect, right: BoundsRect): BoundsRect | undefined => {
  const x = Math.max(left.x, right.x);
  const y = Math.max(left.y, right.y);
  const maxX = Math.min(left.x + left.width, right.x + right.width);
  const maxY = Math.min(left.y + left.height, right.y + right.height);

  return maxX < x || maxY < y ? undefined : { x, y, width: maxX - x, height: maxY - y };
};
