import type { Position, Vector2 } from '@retikz/math';
import { DEG_TO_RAD, pointAtArcAngle } from '@retikz/math';

import type { AxisGeometry, AxisPointFrame, AxisTickLabelPlacementContext } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import { calculateRightHandNormal, createStraightAxisGeometry, snapTrigZero } from '../../../geometry';
import type { IRPlotAxisGuide } from '../../../schemas';
import { AxisPlacementKind } from '../../../schemas';
import { assertNoCartesianOnlyAxisLineGeometry } from '../../guide';
import { isClosedPolarSweep } from './chord';
import { buildPolarFixedRadiusCurve } from './frame';
import { layoutPolarAngularLabel } from './layout';
import type { PolarCoordinateFrame } from './types';

/** 角轴以圆弧切向定位文字，形状刻度保持原生增角方向 */
const buildAngularAxisGeometry = (guide: IRPlotAxisGuide, frame: PolarCoordinateFrame): AxisGeometry => {
  let outer = frame.outerRadius;
  let radialSign: 1 | -1 = 1;
  if (guide.placement?.kind === AxisPlacementKind.Edge) {
    const offset = guide.placement.offset ?? 0;
    if (guide.placement.edge === 'outer') {
      outer = frame.outerRadius + offset;
    } else if (guide.placement.edge === 'inner') {
      outer = Math.max(0, frame.innerRadius - offset);
      radialSign = -1;
    } else {
      throw new RetikzPlotError(`plot: unsupported polar angular axis edge "${guide.placement.edge}"`);
    }
  }

  const [angleRangeStart, angleRangeEnd] = frame.roles.x.scale.range;
  const frameAngularSign = frame.endAngle >= frame.startAngle ? 1 : -1;
  const isAngularReversed =
    angleRangeStart !== angleRangeEnd && (angleRangeEnd >= angleRangeStart ? 1 : -1) !== frameAngularSign;
  const [angleStart, angleEnd] = isAngularReversed
    ? [frame.endAngle, frame.startAngle]
    : [frame.startAngle, frame.endAngle];
  const tangentSign = angleEnd >= angleStart ? 1 : -1;

  const sampleAt = (angle: number): AxisPointFrame | null => {
    if (!Number.isFinite(angle)) return null;
    const radians = angle * DEG_TO_RAD;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    return {
      point: pointAtArcAngle(frame.center, outer, angle),
      tangent: [snapTrigZero(-sin * tangentSign), snapTrigZero(cos * tangentSign)],
      tickShapeTangent: [-sin, cos],
      normal: [cos * radialSign, sin * radialSign],
    };
  };

  const closed = isClosedPolarSweep(angleStart, angleEnd);
  const common = {
    baseline: buildPolarFixedRadiusCurve(frame, outer),
    sampleAt,
    sampleAtRatio: (ratio: number) => sampleAt(angleStart + (angleEnd - angleStart) * ratio),
    placeTickLabel: (context: AxisTickLabelPlacementContext) =>
      layoutPolarAngularLabel(frame.center, outer, radialSign, context),
  };

  return closed ? { ...common, closed: true } : common;
};

/** 径向轴沿当前扇区的原生边投影，与图元共用弦插值 */
const buildRadialAxisGeometry = (guide: IRPlotAxisGuide, frame: PolarCoordinateFrame): AxisGeometry => {
  const scale = frame.roles.y.scale;
  let baseAngle = frame.startAngle;
  let radialOffset = 0;
  let edgeSign: 1 | -1 = -1;
  if (guide.placement?.kind === AxisPlacementKind.Edge) {
    if (guide.placement.edge === 'start') {
      baseAngle = frame.startAngle;
      edgeSign = -1;
    } else if (guide.placement.edge === 'end') {
      baseAngle = frame.endAngle;
      edgeSign = 1;
    } else {
      throw new RetikzPlotError(`plot: unsupported polar radial axis edge "${guide.placement.edge}"`);
    }
    radialOffset = guide.placement.offset ?? 0;
  }
  // 与 mark 及多边形网格共用映射后投影；无效比例尺输出沿用显性非有限坐标
  const projectRawRadius = (radius: number): Position => frame.projectPoint([baseAngle, radius]) ?? [NaN, NaN];
  const unitPoint = projectRawRadius(1);
  const direction = Math.atan2(unitPoint[1] - frame.center[1], unitPoint[0] - frame.center[0]);
  const uprightTangent: Vector2 = [Math.cos(direction), Math.sin(direction)];

  // 由原生边（start/end）和扇区扫描方向统一推导外法向，轴线外移、刻度、标签与标题均指向扇区外侧
  const sweepSign: 1 | -1 = frame.endAngle >= frame.startAngle ? 1 : -1;
  const normal = calculateRightHandNormal(uprightTangent, (edgeSign * sweepSign) as 1 | -1);
  const projectRadius = (radius: number): Position => {
    const raw = projectRawRadius(radius);
    return radialOffset === 0 ? raw : [raw[0] + normal[0] * radialOffset, raw[1] + normal[1] * radialOffset];
  };

  const reversed = scale.range[0] > scale.range[1];
  return createStraightAxisGeometry({
    axisRange: reversed ? [frame.outerRadius, frame.innerRadius] : [frame.innerRadius, frame.outerRadius],
    pointAt: projectRadius,
    tangent: reversed ? [-uprightTangent[0], -uprightTangent[1]] : uprightTangent,
    uprightTangent,
    tickShapeTangent: uprightTangent,
    normal,
  });
};

/** 校验极坐标轴配置并按角色投影 */
export const buildPolarAxisGeometry = (guide: IRPlotAxisGuide, frame: PolarCoordinateFrame): AxisGeometry => {
  assertNoCartesianOnlyAxisLineGeometry(guide);
  if (guide.placement?.kind === AxisPlacementKind.Origin) {
    throw new RetikzPlotError('plot: origin axis placement is only supported for cartesian axes');
  }
  if (guide.placement?.kind === AxisPlacementKind.Side) {
    throw new RetikzPlotError('plot: side axis placement is not supported for polar axes');
  }
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }
  if (guide.ticks?.endpoint !== undefined) {
    throw new RetikzPlotError('plot: ticks.endpoint is only supported for cartesian axes');
  }

  return guide.dimension === 'x' ? buildAngularAxisGeometry(guide, frame) : buildRadialAxisGeometry(guide, frame);
};
