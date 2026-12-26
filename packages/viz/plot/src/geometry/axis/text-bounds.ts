import type { PathLabelPosition } from '@retikz/core';
import { pathLabelPositionRatioOf } from '@retikz/core';
import type { AxisAlignedBounds, Position, Vector2 } from '@retikz/math';
import { RAD_TO_DEG } from '@retikz/math';

import type { AxisTextLayout } from '../../contract';
import { AxisTickLabelOrientation } from '../../schemas';
import { calculateRotatedBoxSize } from '../../shared';

/** 轴标题相对锚点的切向与法向位移 */
export type AxisTitleShift = Readonly<{
  along?: number;
  normal?: number;
}>;

/** 计算二维向量的屏幕角度（度，`0° = +x`，顺时针向 `+y`） */
export const vectorAngleDegrees = (vector: Readonly<Vector2>): number => Math.atan2(vector[1], vector[0]) * RAD_TO_DEG;

/** 计算以 `item.position` 为中心的已旋转坐标轴文本块包围盒（与 Core 节点居中正文几何一致） */
export const calculateAxisTextBounds = (item: AxisTextLayout): AxisAlignedBounds => {
  const [x, y] = item.position;
  const size = calculateRotatedBoxSize(item.size, item.rotate ?? 0);

  return {
    minX: x - size.width / 2,
    maxX: x + size.width / 2,
    minY: y - size.height / 2,
    maxY: y + size.height / 2,
  };
};

/** 按刻度标签显式方向策略与当前位置轴切向计算旋转角度（度） */
export const calculateAxisTickLabelOrientationAngle = (
  orientation: AxisTickLabelOrientation,
  axisTangent: Readonly<Vector2>,
): number => {
  switch (orientation) {
    case AxisTickLabelOrientation.Horizontal:
      return 0;
    case AxisTickLabelOrientation.Vertical:
      return -90;
    case AxisTickLabelOrientation.Axis:
      return vectorAngleDegrees(axisTangent);
  }
};

/** 将轴标题位置关键字或数值折算为沿轴比例（复用 Core 路径标签位置语义） */
export const axisTitlePlacementRatioOf = (placement?: PathLabelPosition | number): number =>
  pathLabelPositionRatioOf(placement);

/** 按切向与法向偏移计算轴标题最终锚点坐标 */
export const calculateShiftedAxisTitlePosition = (
  position: Readonly<Position>,
  tangent: Readonly<Vector2>,
  normal: Readonly<Vector2>,
  shift: AxisTitleShift | undefined,
): Position => {
  const along = shift?.along ?? 0;
  const outward = shift?.normal ?? 0;

  return [
    position[0] + tangent[0] * along + normal[0] * outward,
    position[1] + tangent[1] * along + normal[1] * outward,
  ];
};
