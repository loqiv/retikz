import type { GuideContext, LoweredGuide, ProvenanceContext } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind, BuiltinPlotCoordinate } from '../../schemas';
import { assertNoCartesianOnlyAxisLineGeometry } from './axis-shared';
import { lowerCartesian1DGuide, lowerCartesianGuide } from './cartesian-axis';
import { lowerAngularAxis, lowerRadialAxis } from './polar-axis';

/** 某 dimension 是否为 primary 角色（cartesian x / polar angle）；否则 secondary（y / radius） */
const isPrimaryDimension = (dimension: string): boolean => dimension === 'x';

/** 按坐标帧类型将 axis guide 下沉为网格层与轴层（cartesian1D 走任意角直线轴，polar 走角向或径向轴，其余走二维笛卡尔轴） */
export const lowerGuide = (
  guide: IRPlotAxisGuide,
  guideContext: GuideContext,
  provenance?: ProvenanceContext,
): LoweredGuide => {
  if (guideContext.frame?.type === BuiltinPlotCoordinate.Cartesian1D) {
    if (guide.crossing !== undefined && guide.crossing !== false) {
      throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
    }
    return lowerCartesian1DGuide(guide, guideContext, guideContext.frame, provenance);
  }

  if (guideContext.frame) {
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

    return isPrimaryDimension(guide.dimension)
      ? lowerAngularAxis(guide, guideContext, guideContext.frame, provenance)
      : lowerRadialAxis(guide, guideContext, guideContext.frame, provenance);
  }

  return lowerCartesianGuide(guide, guideContext, provenance);
};
