import type {
  AxisGeometry,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateFrame,
  CoordinateGuideCapability,
  CoordinateAxisDescriptor,
  PositionScale,
  TickSet,
} from '../../contract';
import { coordinateRoleNames } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import { assembleAxisLayout, buildDefaultAxisGeometry } from '../../providers';
import type { IRPlotAxisGuide } from '../../schemas';
import { hasExplicitGuideTickSource } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';
import { assertUniqueAxisPlacement, resolveGuideTicks, sampleVisibleGuideTicks } from '../guide';

const EMPTY_TICKS: TickSet = { values: [], labels: [] };

/** 按坐标系合法角色集校验每根 axis guide 的 dimension，非法维度直接报错 */
export const assertValidGuideDimensions = (
  coordinateType: string,
  roles: ReadonlyArray<DimensionRole>,
  axisGuides: ReadonlyArray<IRPlotAxisGuide>,
): void => {
  for (const guide of axisGuides) {
    if (!isDimensionRole(guide.dimension) || !roles.includes(guide.dimension)) {
      throw new RetikzPlotError(
        `plot: ${coordinateType} coordinate system does not support axis dimension "${guide.dimension}" (valid dimensions: ${roles.join(', ')})`,
        {
          code: RetikzPlotErrorCode.UnsupportedRole,
          details: { role: guide.dimension, available: [...roles], providerKey: coordinateType },
        },
      );
    }
  }
};

/** 统一校验单批已路由的坐标轴 / 网格引导配置：核验坐标系合法维度并检查同角色位置唯一性 */
export const assertCoordinateGuideBatch = (
  frame: Pick<CoordinateFrame, 'type' | 'roles'>,
  guides: ReadonlyArray<IRPlotAxisGuide>,
): void => {
  if (guides.length === 0) return;
  assertValidGuideDimensions(frame.type, coordinateRoleNames(frame.roles), guides);
  assertUniqueAxisPlacement(guides);
};

/** 为指定坐标轴配置按当轮比例尺按需预解析逐轴候选与可见刻度描述符；缺失比例尺（如延迟角色）时返回空刻度而不报错 */
export const resolveCoordinateAxisDescriptors = (
  scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>,
  guides: ReadonlyArray<IRPlotAxisGuide>,
  axisTicksByRole: Readonly<Partial<Record<DimensionRole, TickSet>>> | undefined,
): Array<CoordinateAxisDescriptor> => {
  if (guides.length === 0) return [];

  return guides.map(guide => {
    const dimension = guide.dimension;
    if (!isDimensionRole(dimension)) {
      return { guide, candidateTicks: EMPTY_TICKS, visibleTicks: EMPTY_TICKS };
    }
    const scale = scales[dimension];
    if (scale === undefined) {
      return { guide, candidateTicks: EMPTY_TICKS, visibleTicks: EMPTY_TICKS };
    }
    const collected = axisTicksByRole?.[dimension];
    const candidateTicks =
      !hasExplicitGuideTickSource(guide.ticks) && collected !== undefined
        ? collected
        : resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
    const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.map(value));
    return { guide, candidateTicks, visibleTicks };
  });
};

/** 批量校验后逐轴投影并组装，保留空轴槽位供分面复用 */
export const resolveCoordinateAxes = (
  frame: CoordinateFrame,
  guidesCapability: CoordinateGuideCapability | undefined,
  context: CoordinateAxisLayoutContext,
): Array<CoordinateAxisLayout | null> => {
  if (context.axes.length === 0) return [];
  assertCoordinateGuideBatch(
    frame,
    context.axes.map(axis => axis.guide),
  );

  const { logicalRanges, roleRanges } = context;
  const projectAxis = guidesCapability?.projectAxis;
  return context.axes.map(axis => {
    let geometry: AxisGeometry | null;
    if (projectAxis === undefined) {
      geometry = buildDefaultAxisGeometry(frame, axis, { logicalRanges, roleRanges });
    } else {
      try {
        geometry = projectAxis({ axis, logicalRanges, roleRanges });
      } catch (cause) {
        if (cause instanceof RetikzPlotError) throw cause;
        throw new RetikzPlotError(`plot: coordinate "${frame.type}" guides.projectAxis failed`, { cause });
      }
    }
    if (geometry === null) return null;

    const role = axis.guide.dimension;
    const scale = isDimensionRole(role) ? frame.roles[role]?.scale : undefined;
    return assembleAxisLayout(axis.guide, axis.visibleTicks, scale, geometry, context);
  });
};
