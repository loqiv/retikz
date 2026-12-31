import type { NodeTextAlign } from '@retikz/core';
import type { AxisAlignedBounds, Position, Vector2 } from '@retikz/math';

import type { AxisTickLabelPlacement, AxisTickLabelPlacementContext } from '../../contract';
import { calculateUnitDirection, snapTrigZero } from '../math';

/** 近轴端点定位中判定文字阅读方向与轴法向近垂直的阈值 */
const NEAR_PERPENDICULAR_EPSILON = 1e-6;

/** 二维旋转矩形（OBB），缓存局部正交基底供 SAT 碰撞与投影零分配复用 */
export type RotatedBox = Readonly<{
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  ex: Readonly<Vector2>;
  ey: Readonly<Vector2>;
}>;

const rotatedHalfExtentOnAxis = (
  hw: number,
  hh: number,
  ex: Readonly<Vector2>,
  ey: Readonly<Vector2>,
  axis: Readonly<Vector2>,
): number => hw * Math.abs(ex[0] * axis[0] + ex[1] * axis[1]) + hh * Math.abs(ey[0] * axis[0] + ey[1] * axis[1]);

const isSeparatedOnAxis = (delta: Readonly<Vector2>, axis: Readonly<Vector2>, minDistance: number): boolean =>
  Math.abs(delta[0] * axis[0] + delta[1] * axis[1]) >= minDistance;

/** 按顺时针旋转角（度，0° = +x，屏幕 y 向下）构造文本阅读方向 `ex` 与行高方向 `ey` 局部正交基底 */
export const calculateRotatedFrameAxes = (
  rotateDegrees: number,
): Readonly<{ ex: Readonly<Vector2>; ey: Readonly<Vector2> }> => {
  const ex = calculateUnitDirection(rotateDegrees);
  return {
    ex,
    ey: [snapTrigZero(-ex[1]), ex[0]],
  };
};

/** 构造二维旋转矩形（OBB） */
export const buildRotatedBox = (
  position: Position,
  size: Readonly<{ width: number; height: number }>,
  rotateDegrees = 0,
): RotatedBox => {
  const { ex, ey } = calculateRotatedFrameAxes(rotateDegrees);
  return {
    cx: position[0],
    cy: position[1],
    hw: size.width / 2,
    hh: size.height / 2,
    ex,
    ey,
  };
};

/** 计算旋转矩形的四个顶点屏幕坐标 */
export const calculateRotatedBoxCorners = (box: RotatedBox): readonly [Position, Position, Position, Position] => {
  const dx0 = box.ex[0] * box.hw;
  const dx1 = box.ex[1] * box.hw;
  const dy0 = box.ey[0] * box.hh;
  const dy1 = box.ey[1] * box.hh;
  return [
    [box.cx - dx0 - dy0, box.cy - dx1 - dy1],
    [box.cx + dx0 - dy0, box.cy + dx1 - dy1],
    [box.cx + dx0 + dy0, box.cy + dx1 + dy1],
    [box.cx - dx0 + dy0, box.cy - dx1 + dy1],
  ];
};

/** 计算旋转矩形在屏幕坐标轴上的精确外接包围盒（零顶点数组分配） */
export const calculateRotatedBoxBounds = (box: RotatedBox): AxisAlignedBounds => {
  const halfX = box.hw * Math.abs(box.ex[0]) + box.hh * Math.abs(box.ey[0]);
  const halfY = box.hw * Math.abs(box.ex[1]) + box.hh * Math.abs(box.ey[1]);
  return {
    minX: box.cx - halfX,
    maxX: box.cx + halfX,
    minY: box.cy - halfY,
    maxY: box.cy + halfY,
  };
};

/** 计算旋转矩形沿指定单位法向的完整跨度（`W * |ex·n| + H * |ey·n|`） */
export const calculateRotatedNormalSpan = (
  size: Readonly<{ width: number; height: number }>,
  rotateDegrees: number,
  normal: Readonly<Vector2>,
): number => {
  const { ex, ey } = calculateRotatedFrameAxes(rotateDegrees);
  return 2 * rotatedHalfExtentOnAxis(size.width / 2, size.height / 2, ex, ey, normal);
};

/** 沿指定原点与单位轴计算旋转矩形的精确投影区间 `[min, max]` */
export const projectRotatedBoxAlongAxis = (
  box: RotatedBox,
  origin: Position,
  unitAxis: Readonly<Vector2>,
): Readonly<{ min: number; max: number }> => {
  const center = (box.cx - origin[0]) * unitAxis[0] + (box.cy - origin[1]) * unitAxis[1];
  const halfExtent = rotatedHalfExtentOnAxis(box.hw, box.hh, box.ex, box.ey, unitAxis);
  return { min: center - halfExtent, max: center + halfExtent };
};

/**
 * 精确二维 OBB 4 轴分离轴（SAT）冲突判据
 * @description 全部 4 条局部轴投影间隙严格 `< separation` 时判为冲突；`separation === 0` 时边缘相切不判重叠
 */
export const doRotatedBoxesOverlap = (a: RotatedBox, b: RotatedBox, separation = 0): boolean => {
  const delta: Readonly<Vector2> = [b.cx - a.cx, b.cy - a.cy];

  const r00 = Math.abs(a.ex[0] * b.ex[0] + a.ex[1] * b.ex[1]);
  const r01 = Math.abs(a.ex[0] * b.ey[0] + a.ex[1] * b.ey[1]);
  const r10 = Math.abs(a.ey[0] * b.ex[0] + a.ey[1] * b.ex[1]);
  const r11 = Math.abs(a.ey[0] * b.ey[0] + a.ey[1] * b.ey[1]);

  if (isSeparatedOnAxis(delta, a.ex, a.hw + b.hw * r00 + b.hh * r01 + separation)) return false;
  if (isSeparatedOnAxis(delta, a.ey, a.hh + b.hw * r10 + b.hh * r11 + separation)) return false;
  if (isSeparatedOnAxis(delta, b.ex, a.hw * r00 + a.hh * r10 + b.hw + separation)) return false;
  if (isSeparatedOnAxis(delta, b.ey, a.hw * r01 + a.hh * r11 + b.hh + separation)) return false;

  return true;
};

/** 按当前刻度法向与旋转角推导近轴端点对齐的默认水平对齐方式 */
export const defaultNearAxisTextAlignOf = (normal: Readonly<Vector2>, rotate: number): NodeTextAlign => {
  const { ex } = calculateRotatedFrameAxes(rotate);
  const projection = ex[0] * normal[0] + ex[1] * normal[1];
  if (Math.abs(projection) <= NEAR_PERPENDICULAR_EPSILON) return 'middle';
  return projection < 0 ? 'end' : 'start';
};

/**
 * 统一近轴端点定位：保持初始放置阶段标签距轴线最小法向净距恒为 `tickLength + tickLabelGap`，
 * 并使斜转与侧轴标签的近轴端正对刻度法向延长线
 */
export const placeAxisTickLabelNearAxis = ({
  frame: { point, normal },
  size: { width, height },
  rotate,
  tickLength,
  tickLabelGap,
}: AxisTickLabelPlacementContext): AxisTickLabelPlacement => {
  const { ex, ey } = calculateRotatedFrameAxes(rotate);
  const anchorDistance = tickLength + tickLabelGap;
  const ax = point[0] + normal[0] * anchorDistance;
  const ay = point[1] + normal[1] * anchorDistance;
  const projection = ex[0] * normal[0] + ex[1] * normal[1];
  const halfHeightNormal = (height / 2) * Math.abs(ey[0] * normal[0] + ey[1] * normal[1]);

  if (Math.abs(projection) <= NEAR_PERPENDICULAR_EPSILON) {
    const offset = (width / 2) * Math.abs(projection) + halfHeightNormal;
    return {
      position: [ax + normal[0] * offset, ay + normal[1] * offset],
      textAlign: 'middle',
    };
  }

  if (projection < -NEAR_PERPENDICULAR_EPSILON) {
    return {
      position: [
        ax - (width / 2) * ex[0] + normal[0] * halfHeightNormal,
        ay - (width / 2) * ex[1] + normal[1] * halfHeightNormal,
      ],
      textAlign: 'end',
    };
  }

  return {
    position: [
      ax + (width / 2) * ex[0] + normal[0] * halfHeightNormal,
      ay + (width / 2) * ex[1] + normal[1] * halfHeightNormal,
    ],
    textAlign: 'start',
  };
};
