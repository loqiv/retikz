import type { TextBlockMeasurer } from '@retikz/core';
import { FieldMeasurementType } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { NumericRange, Position, Vector2 } from '@retikz/math';

import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateFrame,
  CoordinateGuideCapability,
  DimensionRole,
  TickSet,
} from '../../contract';
import { isDimensionRole } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { Segment } from '../../providers';
import {
  assertNoCartesianOnlyAxisLineGeometry,
  assertUniqueAxisPlacement,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  calculateAxisTickLength,
  calculateShiftedAxisTitlePosition,
  finalizeAxisLayout,
  hasAxisTickShape,
  layoutTickLabels,
  resolveAxisTitle,
  resolveAxisTitlePlacementRatio,
  resolveAxisTitleRotation,
  resolveAxisTitleTextStyle,
} from '../../providers';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind } from '../../schemas';
import { buildGuideTextMeasurement, calculateRotatedBoxSize, DEFAULT_AXIS_LABEL_GAP } from '../../shared';
import { resolveGuideTicks, sampleVisibleGuideTicks } from '../guide';

/** 自定义坐标系轴线密采样点数（沿投影曲线取样连成轴线） */
const CUSTOM_AXIS_SAMPLES = 40;

type GenericAxisLayoutOptions = Readonly<{
  fontSize: number;
  labelGap?: number;
  measure: TextBlockMeasurer;
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
  roleRanges?: Partial<Record<DimensionRole, NumericRange>>;
}>;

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
      );
    }
  }
};

/** 统一校验单批已路由的坐标轴 / 网格引导配置：核验坐标系合法维度并按规范角色名检查位置唯一性 */
export const validateCoordinateGuideBatch = (
  frame: Pick<CoordinateFrame, 'type' | 'roles'>,
  guidesCapability: Pick<CoordinateGuideCapability, 'axisRoleName'> | undefined,
  guides: ReadonlyArray<IRPlotAxisGuide>,
): void => {
  if (guides.length === 0) return;
  assertValidGuideDimensions(frame.type, frame.roles, guides);
  const axisRoleName = guidesCapability?.axisRoleName;
  assertUniqueAxisPlacement(
    guides,
    axisRoleName === undefined
      ? undefined
      : dimension => (isDimensionRole(dimension) ? axisRoleName(dimension) : dimension),
  );
};

/** 基于通用 `CoordinateFrame` 计算单条角色坐标轴的纯领域几何布局；缺少对应 `roleScale` 或无可绘内容时返回 `null` */
export const layoutGenericAxis = (
  frame: CoordinateFrame,
  guide: IRPlotAxisGuide,
  { fontSize, labelGap: configuredLabelGap, measure, axisTicksByRole, roleRanges }: GenericAxisLayoutOptions,
): CoordinateAxisLayout | null => {
  assertNoCartesianOnlyAxisLineGeometry(guide);
  if (guide.placement !== undefined && guide.placement.kind !== AxisPlacementKind.Auto) {
    throw new RetikzPlotError(`plot: "${guide.placement.kind}" axis placement is not supported for custom axes`);
  }
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes');
  }
  if (guide.ticks?.endpoint !== undefined) {
    throw new RetikzPlotError('plot: ticks.endpoint is only supported for cartesian axes');
  }

  const dimension = guide.dimension;
  if (!isDimensionRole(dimension)) return null;
  const scale = frame.roleScales?.[dimension];
  if (!scale) return null;

  const candidateTicks =
    axisTicksByRole?.[dimension] ?? resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
  const ticks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
  const tickEntries = ticks.values
    .map((raw, index) => ({ raw, mapped: scale.coordinate(raw), label: ticks.labels[index] ?? String(raw) }))
    .filter(entry => Number.isFinite(entry.mapped));
  if (tickEntries.length === 0) return null;

  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;

  // 其它角色锚在各自 scale 首刻度（≈ domain 起点）；按 frame.roles 序拼 values 喂 projectRoles
  const anchorByRole = new Map<DimensionRole, unknown>();
  const mappedAnchorByRole = new Map<DimensionRole, number>();
  for (const role of frame.roles) {
    if (role === guide.dimension) continue;
    const roleScale = frame.roleScales?.[role];
    const anchorValue = roleScale ? roleScale.ticks().values[0] : 0;
    anchorByRole.set(role, anchorValue);
    const mappedAnchor = roleScale ? roleScale.coordinate(anchorValue) : 0;
    mappedAnchorByRole.set(role, Number.isFinite(mappedAnchor) ? mappedAnchor : 0);
  }

  const valuesAt = (value: unknown): Array<unknown> =>
    frame.roles.map(role => (role === guide.dimension ? value : anchorByRole.get(role)));
  const mappedValuesAt = (mapped: number): Array<number> =>
    frame.roles.map(role => (role === guide.dimension ? mapped : (mappedAnchorByRole.get(role) ?? 0)));

  const projectAt = (value: unknown): Position | null => frame.projectRoles(valuesAt(value));

  const isDiscreteScale = scale.tickKind === FieldMeasurementType.Categorical || scale.bandwidth > 0 || scale.step > 0;
  const numericTicks = isDiscreteScale
    ? []
    : tickEntries
        .map(entry => (typeof entry.raw === 'number' && Number.isFinite(entry.raw) ? entry.raw : NaN))
        .filter(Number.isFinite);
  const useContinuousRawDomain = !isDiscreteScale && numericTicks.length === tickEntries.length;
  const lo = useContinuousRawDomain ? numericTicks[0] : 0;
  const hi = useContinuousRawDomain ? numericTicks[numericTicks.length - 1] : 0;
  const span = hi - lo;
  const [rangeStart, rangeEnd] = roleRanges?.[dimension] ?? scale.range();
  const hasMappedRange = Number.isFinite(rangeStart) && Number.isFinite(rangeEnd);
  const mappedSpan = hasMappedRange ? rangeEnd - rangeStart : 0;
  const [activeRangeStart, activeRangeEnd] = scale.range();
  const activeSpan =
    Number.isFinite(activeRangeStart) && Number.isFinite(activeRangeEnd)
      ? activeRangeEnd - activeRangeStart
      : mappedSpan;
  const mappedEpsilon = activeSpan === 0 ? 1 : activeSpan * 1e-3;
  const DEFAULT_FALLBACK_TANGENT: Vector2 = [1, 0];
  const isNonZeroVector = (v: Vector2): boolean => Math.hypot(v[0], v[1]) > 1e-12;

  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);

  // 轴线：优先沿 mapped range 参数密采样（兼顾分类与连续），否则对连续数值采样或连接离散刻度点
  const axisLinePoints: Array<Position> = (() => {
    if (frame.projectMappedRoles !== undefined && hasMappedRange) {
      const points: Array<Position> = [];
      for (let i = 0; i <= CUSTOM_AXIS_SAMPLES; i += 1) {
        const mapped = rangeStart + (mappedSpan * i) / CUSTOM_AXIS_SAMPLES;
        const point = frame.projectMappedRoles(mappedValuesAt(mapped));
        if (point) points.push(point);
      }
      return points;
    }
    if (useContinuousRawDomain) {
      const points: Array<Position> = [];
      for (let i = 0; i <= CUSTOM_AXIS_SAMPLES; i += 1) {
        const point = projectAt(lo + (span * i) / CUSTOM_AXIS_SAMPLES);
        if (point) points.push(point);
      }
      return points;
    }
    return tickEntries.flatMap(entry => {
      const point = projectAt(entry.raw);
      return point === null ? [] : [point];
    });
  })();
  const baseline: AxisBaselineLayout | undefined =
    axisLineStyle === false || axisLinePoints.length < 2
      ? undefined
      : { curve: { kind: 'polyline', points: axisLinePoints } };

  // 刻度与标签优先使用解析切向，其次沿映射空间差分，再退回连续原值差分或相邻刻度向量（单刻度时采用确定性切向）
  const epsilon = span === 0 ? 1 : span * 1e-3;
  const projectedTicks = tickEntries.map(entry => projectAt(entry.raw));

  const pointAndTangent = (entryIndex: number): [Position, Vector2] | null => {
    const entry = tickEntries[entryIndex];
    if (frame.tangentAt) {
      if (!frame.mapRoles || !frame.projectMappedRoles) {
        throw new RetikzPlotError('Coordinate tangentAt requires mapRoles and projectMappedRoles');
      }
      const mapped = frame.mapRoles(valuesAt(entry.raw));
      if (mapped === null) return null;
      const origin = frame.projectMappedRoles(mapped);
      const tangent = frame.tangentAt(dimension, mapped);
      return origin && tangent ? [origin, tangent] : null;
    }

    const point = projectedTicks[entryIndex];
    if (!point) return null;

    if (frame.projectMappedRoles !== undefined) {
      const before = frame.projectMappedRoles(mappedValuesAt(entry.mapped - mappedEpsilon)) ?? point;
      const after = frame.projectMappedRoles(mappedValuesAt(entry.mapped + mappedEpsilon)) ?? point;
      const mappedTangent: Vector2 = [after[0] - before[0], after[1] - before[1]];
      if (isNonZeroVector(mappedTangent)) return [point, mappedTangent];
    }

    if (useContinuousRawDomain && typeof entry.raw === 'number') {
      const before = projectAt(entry.raw - epsilon) ?? point;
      const after = projectAt(entry.raw + epsilon) ?? point;
      const rawTangent: Vector2 = [after[0] - before[0], after[1] - before[1]];
      if (isNonZeroVector(rawTangent)) return [point, rawTangent];
    }

    const prev =
      projectedTicks
        .slice(0, entryIndex)
        .reverse()
        .find((item): item is Position => item !== null) ?? point;
    const next = projectedTicks.slice(entryIndex + 1).find((item): item is Position => item !== null) ?? point;
    const chordTangent: Vector2 = [next[0] - prev[0], next[1] - prev[1]];
    return [point, isNonZeroVector(chordTangent) ? chordTangent : DEFAULT_FALLBACK_TANGENT];
  };

  const titlePointAndTangent = (ratio: number): [Position, Vector2] | null => {
    if (frame.tangentAt && frame.projectMappedRoles && hasMappedRange) {
      const mapped = mappedValuesAt(rangeStart + mappedSpan * ratio);
      const origin = frame.projectMappedRoles(mapped);
      const tangent = frame.tangentAt(dimension, mapped);
      return origin && tangent ? [origin, tangent] : null;
    }
    if (frame.projectMappedRoles !== undefined && hasMappedRange) {
      const targetMapped = rangeStart + mappedSpan * ratio;
      const point = frame.projectMappedRoles(mappedValuesAt(targetMapped));
      if (point) {
        const before = frame.projectMappedRoles(mappedValuesAt(targetMapped - mappedEpsilon)) ?? point;
        const after = frame.projectMappedRoles(mappedValuesAt(targetMapped + mappedEpsilon)) ?? point;
        const mappedTangent: Vector2 = [after[0] - before[0], after[1] - before[1]];
        return [point, isNonZeroVector(mappedTangent) ? mappedTangent : DEFAULT_FALLBACK_TANGENT];
      }
    }
    if (useContinuousRawDomain) {
      const value = lo + span * ratio;
      const point = projectAt(value);
      if (!point) return null;
      const before = projectAt(value - epsilon) ?? point;
      const after = projectAt(value + epsilon) ?? point;
      const rawTangent: Vector2 = [after[0] - before[0], after[1] - before[1]];
      return [point, isNonZeroVector(rawTangent) ? rawTangent : DEFAULT_FALLBACK_TANGENT];
    }
    if (axisLinePoints.length === 0) return null;
    const clampedIndex = Math.max(
      0,
      Math.min(axisLinePoints.length - 1, Math.round(ratio * (axisLinePoints.length - 1))),
    );
    const point = axisLinePoints[clampedIndex];
    const prev = axisLinePoints[Math.max(0, clampedIndex - 1)];
    const next = axisLinePoints[Math.min(axisLinePoints.length - 1, clampedIndex + 1)];
    const chordTangent: Vector2 = [next[0] - prev[0], next[1] - prev[1]];
    return [point, isNonZeroVector(chordTangent) ? chordTangent : DEFAULT_FALLBACK_TANGENT];
  };

  const tickLines: Array<Segment> = [];
  const tickShapes: Array<AxisTickShapePlacement> = [];
  const tickLabelItems: Array<AxisTextLayout> = [];
  const tickTangents: Array<Vector2> = [];

  if (tickLineStyle !== false || shapeTickEnabled || showLabels) {
    for (const [entryIndex, tick] of tickEntries.entries()) {
      const resolved = pointAndTangent(entryIndex);
      if (!resolved) continue;

      const [point, tangent] = resolved;
      const unitTangent = vector2.normalize(tangent, [0, 0]);
      const normal = vector2.normal(unitTangent);
      if (tickLineStyle !== false) {
        tickLines.push([point, [point[0] + normal[0] * tickLength, point[1] + normal[1] * tickLength]]);
      }
      if (shapeTickEnabled) {
        tickShapes.push({ point, normal, tangent: unitTangent });
      }
      if (showLabels) {
        const size = measure(buildGuideTextMeasurement(tick.label, tickLabelStyle, fontSize));
        const offset =
          tickLength + tickLabelGap + (Math.abs(normal[0]) * size.width + Math.abs(normal[1]) * size.height) / 2;
        tickTangents.push(unitTangent);
        tickLabelItems.push({
          text: tick.label,
          position: [point[0] + normal[0] * offset, point[1] + normal[1] * offset],
          size,
          ...(tickLabelStyle.textAlign !== undefined ? { textAlign: tickLabelStyle.textAlign } : {}),
        });
      }
    }
  }

  const tickLabels = layoutTickLabels(guide, tickLabelItems, {
    mode: 'generic',
    axis: 'both',
    tickTangents,
  });

  const title: AxisTextLayout | undefined = (() => {
    const resolvedTitle = resolveAxisTitle(guide);
    if (resolvedTitle === null) return undefined;

    const placementRatio = resolveAxisTitlePlacementRatio(resolvedTitle.placement);
    const resolved = titlePointAndTangent(placementRatio);
    if (!resolved) return undefined;

    const [point, tangent] = resolved;
    const unitTangent = vector2.normalize(tangent, [0, 0]);
    const normal = vector2.normal(unitTangent);
    const rotate = resolveAxisTitleRotation(resolvedTitle, undefined, unitTangent);
    const titleStyle = resolveAxisTitleTextStyle(resolvedTitle, unitTangent);
    const unrotatedSize = measure(buildGuideTextMeasurement(resolvedTitle.text, titleStyle, fontSize));
    const titleSize = calculateRotatedBoxSize(unrotatedSize, rotate ?? 0);
    const labelBand = Math.max(
      0,
      ...tickLabels.map(label => {
        const size = calculateRotatedBoxSize(label.size, label.rotate ?? 0);
        return Math.abs(normal[0]) * size.width + Math.abs(normal[1]) * size.height;
      }),
    );
    const offset =
      tickLength +
      tickLabelGap +
      labelBand +
      (resolvedTitle.padding ?? labelGap) +
      (Math.abs(normal[0]) * titleSize.width + Math.abs(normal[1]) * titleSize.height) / 2;
    const basePosition: Position = [point[0] + normal[0] * offset, point[1] + normal[1] * offset];

    return {
      text: resolvedTitle.text,
      position: calculateShiftedAxisTitlePosition(basePosition, unitTangent, normal, resolvedTitle.shift),
      size: unrotatedSize,
      ...(rotate !== undefined ? { rotate } : {}),
      ...(titleStyle.textAlign !== undefined ? { textAlign: titleStyle.textAlign } : {}),
    };
  })();

  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines.length > 0 ? { tickLines } : {}),
    ...(tickShapes.length > 0 ? { tickShapes } : {}),
    tickLabels,
    ...(title !== undefined ? { title } : {}),
  });
};

/** 批量解析坐标轴纯领域几何布局：先校验合法维度与唯一放置，再调用坐标系专属 `guides.layoutAxes` 或通用曲轴回退 */
export const resolveCoordinateAxes = (
  frame: CoordinateFrame,
  guidesCapability: CoordinateGuideCapability | undefined,
  context: CoordinateAxisLayoutContext,
): Array<CoordinateAxisLayout | null> => {
  if (context.guides.length === 0) return [];
  validateCoordinateGuideBatch(frame, guidesCapability, context.guides);

  if (guidesCapability?.layoutAxes !== undefined) {
    let layouts: Array<CoordinateAxisLayout | null>;
    try {
      layouts = guidesCapability.layoutAxes(context);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: coordinate "${frame.type}" guides.layoutAxes failed`, { cause });
    }
    if (layouts.length !== context.guides.length) {
      throw new RetikzPlotError(
        `plot: coordinate "${frame.type}" guides.layoutAxes returned ${layouts.length} layout(s) for ${context.guides.length} guide(s)`,
      );
    }
    return layouts;
  }

  return context.guides.map(guide =>
    layoutGenericAxis(frame, guide, {
      fontSize: context.fontSize,
      labelGap: context.labelGap,
      measure: context.textMeasurer,
      axisTicksByRole: context.axisTicksByRole,
      roleRanges: context.roleRanges,
    }),
  );
};
