import type {
  AxisGeometry,
  CoordinateAxisDescriptor,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateFrame,
  CoordinateGuideCapability,
  PositionScale,
  TickSet,
} from '../../contract';
import { coordinateRoleNames } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import {
  assembleAxisLayout,
  buildDefaultAxisGeometry,
  detectAxisCrossings,
  sampleAxisVisibleTicks,
} from '../../providers';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind, hasExplicitGuideTickSource } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { isDimensionRole } from '../../shared';
import { resolveGuideTicks } from './ticks';

const EMPTY_TICKS: TickSet = { values: [], labels: [] };

/** 格式化坐标轴放置位置的唯一键，用于检测同位置重复声明；offset 仅作几何位移，不参与唯一性判定 */
const formatAxisPlacementKey = (guide: IRPlotAxisGuide): string => {
  const role = guide.dimension;
  const placement = guide.placement;
  if (placement === undefined) return `${role}:auto`;
  switch (placement.kind) {
    case AxisPlacementKind.Origin:
      return `${role}:origin:${String(placement.origin ?? 0)}:${placement.tickSide ?? (role === 'x' ? 'bottom' : 'left')}`;
    default:
      return `${role}:edge:${placement.edge}`;
  }
};

/** 校验同一坐标角色与放置位置上至多只声明一根坐标轴（按 `formatAxisPlacementKey` 判重），重复时抛出 `RetikzPlotError` */
export const assertUniqueAxisPlacement = (guides: ReadonlyArray<IRPlotAxisGuide>): void => {
  const seen = new Set<string>();

  for (const guide of guides) {
    const key = formatAxisPlacementKey(guide);
    if (seen.has(key)) {
      throw new RetikzPlotError(
        `plot: duplicate axis for placement "${key}"; one axis per coordinate role and placement`,
        {
          code: RetikzPlotErrorCode.GuideInvalid,
          details: { received: key },
        },
      );
    }

    seen.add(key);
  }
};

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
    const visibleTicks = sampleAxisVisibleTicks(candidateTicks, guide.ticks, value => scale.map(value));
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
  const projected = context.axes.map(axis => {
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
    return { guide: axis.guide, ticks: axis.visibleTicks, scale, geometry };
  });

  const crossingsByAxis = detectAxisCrossings(projected);
  return projected.map((entry, index) => {
    if (entry === null) return null;
    const crossings = crossingsByAxis[index];
    return assembleAxisLayout(
      entry.guide,
      entry.ticks,
      entry.scale,
      entry.geometry,
      crossings.length > 0 ? { ...context, crossings } : context,
    );
  });
};
