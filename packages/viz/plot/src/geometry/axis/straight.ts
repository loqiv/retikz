import type { NumericRange, Position, Vector2 } from '@retikz/math';

import type { AxisGeometry, AxisPointFrame } from '../../contract';
import { calculateRotatedNormalSpan } from './label-layout';

type StraightAxisOptions = Pick<AxisGeometry, 'allowCrossing' | 'titleFallbackRotation'> &
  Pick<AxisPointFrame, 'tangent' | 'normal' | 'uprightTangent' | 'tickShapeTangent'> &
  Readonly<{
    axisRange: NumericRange;
    pointAt: (scalar: number) => Position;
  }>;

/** 矩形包围盒沿单位法向的半投影长度 */
export const normalHalfExtentOf = (normal: Readonly<Vector2>, width: number, height: number): number =>
  calculateRotatedNormalSpan({ width, height }, 0, normal) / 2;

/** 按有向跨度与标量投影构造直线轴，基线与标题共用同一参数方向 */
export const createStraightAxisGeometry = ({
  axisRange: [start, end],
  pointAt,
  tangent,
  uprightTangent,
  tickShapeTangent,
  normal,
  ...policy
}: StraightAxisOptions): AxisGeometry => {
  const endpoints = [pointAt(start), pointAt(end)] as const;
  const sampleAt = (scalar: number): AxisPointFrame | null =>
    Number.isFinite(scalar) ? { point: pointAt(scalar), tangent, uprightTangent, tickShapeTangent, normal } : null;

  return {
    ...policy,
    straight: true,
    endpoints,
    baseline: [
      { kind: 'move', to: endpoints[0] },
      { kind: 'line', to: endpoints[1] },
    ],
    sampleAt,
    sampleAtRatio: ratio => sampleAt(start + (end - start) * ratio),
  };
};
