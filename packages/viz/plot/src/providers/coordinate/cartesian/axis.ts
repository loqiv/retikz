import type { Side } from '@retikz/core';
import type { BoundsRect, NumericRange, Position, Vector2 } from '@retikz/math';

import type { AxisGeometry, PositionScale } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { calculateRightHandNormal, calculateUnitDirection, createStraightAxisGeometry } from '../../../geometry';
import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisPlacementKind } from '../../../schemas';

const cartesianAxisSideFromEdge = (edge: string): Side => {
  if (edge !== 'top' && edge !== 'right' && edge !== 'bottom' && edge !== 'left') {
    throw new RetikzPlotError(
      `plot: cartesian axis edge placement must be one of top, right, bottom, or left (got "${edge}")`,
    );
  }
  return edge;
};

const cartesianAxisSideOf = (guide: IRPlotAxisGuide, isX: boolean): Side => {
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return isX ? 'bottom' : 'left';
  }

  const side =
    placement.kind === AxisPlacementKind.Edge
      ? cartesianAxisSideFromEdge(placement.edge)
      : placement.kind === AxisPlacementKind.Origin
        ? (placement.tickSide ?? (isX ? 'bottom' : 'left'))
        : placement.side;
  const isValid = isX ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';
  if (!isValid) {
    const axisName = isX ? 'x' : 'y';
    const expected = isX ? 'top or bottom' : 'left or right';
    const qualifier = placement.kind === AxisPlacementKind.Origin ? 'origin axis tickSide' : 'axis only supports';
    throw new RetikzPlotError(
      placement.kind === AxisPlacementKind.Origin
        ? `plot: cartesian ${axisName} ${qualifier} must be ${expected} (got "${side}")`
        : `plot: cartesian ${axisName} ${qualifier} ${expected} side placement (got "${side}")`,
    );
  }

  return side;
};

const cartesian1DPlacementOf = (guide: IRPlotAxisGuide): { sideSign: 1 | -1; offset: number } => {
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) {
    return { sideSign: 1, offset: 0 };
  }

  if (placement.kind === AxisPlacementKind.Edge) {
    if (placement.edge === 'positive') return { sideSign: 1, offset: placement.offset ?? 0 };
    if (placement.edge === 'negative') return { sideSign: -1, offset: placement.offset ?? 0 };

    throw new RetikzPlotError(
      `plot: cartesian1D axis edge placement only supports "positive" or "negative" (got "${placement.edge}")`,
    );
  }

  throw new RetikzPlotError(
    `plot: cartesian1D axis only supports "auto" or edge placement ("positive" | "negative") (got "${placement.kind}")`,
  );
};

/** 二维笛卡尔轴按绘图区确定跨度，原点位置仍使用当前比例尺映射 */
export const buildCartesianAxisGeometry = (
  guide: IRPlotAxisGuide,
  plotArea: BoundsRect,
  projectX: PositionScale,
  projectY: PositionScale,
): AxisGeometry => {
  const isX = guide.dimension === 'x';
  const side = cartesianAxisSideOf(guide, isX);
  const sign = side === 'top' || side === 'left' ? -1 : 1;
  const { placement } = guide;
  const offset = placement && placement.kind !== AxisPlacementKind.Auto ? (placement.offset ?? 0) : 0;
  const edge = isX
    ? plotArea.y + (side === 'top' ? 0 : plotArea.height)
    : plotArea.x + (side === 'left' ? 0 : plotArea.width);
  const origin =
    placement?.kind === AxisPlacementKind.Origin ? (isX ? projectY : projectX).map(placement.origin ?? 0) : edge;
  const fixed = origin + sign * offset;
  const lo = isX ? plotArea.x : plotArea.y;
  const hi = lo + (isX ? plotArea.width : plotArea.height);
  const [start, end] = (isX ? projectX : projectY).range;
  const ascending = isX ? start <= end : start < end;
  const normal: Vector2 = isX ? [0, sign] : [sign, 0];
  const tangent: Vector2 = isX ? [ascending ? 1 : -1, 0] : [0, ascending ? 1 : -1];
  // 反向水平轴保留有向锚点和偏移，文字始终正立
  const uprightTangent: Vector2 = isX ? [1, 0] : tangent;
  return createStraightAxisGeometry({
    axisRange: ascending ? [lo, hi] : [hi, lo],
    pointAt: scalar => (isX ? [scalar, fixed] : [fixed, scalar]),
    tangent,
    uprightTangent,
    normal,
    allowCrossing: true,
    titleFallbackRotation: isX ? undefined : side === 'right' ? -90 : 90,
    tickLabelDescriptor: {
      mode: isX ? 'cartesian-x' : 'cartesian-y',
      axis: isX ? 'x' : 'y',
      axisRange: [lo, hi],
      rotationAlign: 'endpoint',
    },
  });
};

/** 一维直线轴以局部原点、方向与视觉跨度投影 */
export const buildCartesian1DAxisGeometry = (
  guide: IRPlotAxisGuide,
  origin: Position,
  angle: number,
  axisRange: NumericRange,
): AxisGeometry => {
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }

  const { sideSign, offset } = cartesian1DPlacementOf(guide);
  const uprightTangent = calculateUnitDirection(angle);
  const normal = calculateRightHandNormal(uprightTangent, sideSign);
  const shiftedOrigin: Position = [origin[0] + normal[0] * offset, origin[1] + normal[1] * offset];
  return createStraightAxisGeometry({
    axisRange,
    pointAt: scalar => [shiftedOrigin[0] + uprightTangent[0] * scalar, shiftedOrigin[1] + uprightTangent[1] * scalar],
    tangent: axisRange[1] >= axisRange[0] ? uprightTangent : [-uprightTangent[0], -uprightTangent[1]],
    uprightTangent,
    tickShapeTangent: uprightTangent,
    normal,
    tickLabelDescriptor: {
      mode: 'generic',
      axis: 'both',
      rotationAlign: 'auto-support',
      preRotateLabelSupport: true,
    },
  });
};
