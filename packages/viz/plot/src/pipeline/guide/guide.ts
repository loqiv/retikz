import type { GuideContext, LoweredGuide, ProvenanceContext } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind } from '../../schemas';
import { assertNoCartesianOnlyAxisLineGeometry } from './axis-shared';
import { lowerCartesianGuide } from './cartesian-axis';
import { lowerAngularAxis, lowerRadialAxis } from './polar-axis';

/** 某 dimension 是否为 primary 角色（cartesian x / polar angle）；否则 secondary（y / radius） */
const isPrimaryDimension = (dimension: string): boolean => dimension === 'x';

/** 按坐标帧类型将 axis guide 下沉为网格层与轴层（polar 走角向或径向轴，其余走笛卡尔轴）；origin 定位仅支持笛卡尔坐标 */
export const lowerGuide = (guide: IRPlotAxisGuide, ctx: GuideContext, context?: ProvenanceContext): LoweredGuide => {
  if (ctx.frame) {
    assertNoCartesianOnlyAxisLineGeometry(guide);
  }

  if (guide.placement?.kind === AxisPlacementKind.Origin && ctx.frame) {
    throw new RetikzPlotError('plot: origin axis placement is only supported for cartesian axes');
  }

  if (ctx.frame) {
    return isPrimaryDimension(guide.dimension)
      ? lowerAngularAxis(guide, ctx, ctx.frame, context)
      : lowerRadialAxis(guide, ctx, ctx.frame, context);
  }

  return lowerCartesianGuide(guide, ctx, context);
};
