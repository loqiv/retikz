import type { AxisAlignedBounds, Vector2 } from '@retikz/math';
import { vector2 } from '@retikz/math';

import type { AxisTextLayout } from '../../contract';
import { AxisTickLabelOrientation } from '../../schemas';
import { calculateRotatedBoxSize } from '../../shared';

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
      return vector2.toAngleDegrees(axisTangent);
  }
};
