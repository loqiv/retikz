import { FieldMeasurementType } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type {
  AxisBaselineLayout,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateFrame,
  CoordinateGuideCapability,
  InputAxisLayout,
  PositionScale,
  TickSet,
} from '../../contract';
import { coordinateRoleNames } from '../../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../../error';
import {
  axisTitlePlacementRatioOf,
  calculateShiftedAxisTitlePosition,
  canProjectSegment,
  createEmptyTicks,
  pointsToLineCommands,
  projectCoordinateSegment,
  sampleCurveCommands,
} from '../../geometry';
import type { Segment } from '../../providers';
import {
  assertNoCartesianOnlyAxisLineGeometry,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  axisTitleOf,
  axisTitleRotationOf,
  axisTitleTextStyleOf,
  calculateAxisTickLength,
  finalizeAxisLayout,
  hasAxisTickShape,
  layoutTickLabels,
} from '../../providers';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind, hasExplicitGuideTickSource } from '../../schemas';
import type { DimensionRole } from '../../shared';
import {
  buildGuideTextMeasurement,
  calculateRotatedBoxSize,
  DEFAULT_AXIS_LABEL_GAP,
  isDimensionRole,
} from '../../shared';
import { assertUniqueAxisPlacement, resolveGuideTicks, sampleVisibleGuideTicks } from '../guide';

const EMPTY_TICKS = createEmptyTicks();

type GenericAxisLayoutOptions = Pick<
  CoordinateAxisLayoutContext,
  'logicalRanges' | 'fontSize' | 'labelGap' | 'textMeasurer' | 'roleRanges'
>;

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

/** 统一校验单批已路由的坐标轴 / 网格引导配置：核验坐标系合法维度并按规范角色名检查位置唯一性 */
export const validateCoordinateGuideBatch = (
  frame: Pick<CoordinateFrame, 'type' | 'roles'>,
  guidesCapability: Pick<CoordinateGuideCapability, 'axisRoleName'> | undefined,
  guides: ReadonlyArray<IRPlotAxisGuide>,
): void => {
  if (guides.length === 0) return;
  assertValidGuideDimensions(frame.type, coordinateRoleNames(frame.roles), guides);
  const axisRoleName = guidesCapability?.axisRoleName;
  assertUniqueAxisPlacement(
    guides,
    axisRoleName === undefined
      ? undefined
      : dimension => (isDimensionRole(dimension) ? axisRoleName(dimension) : dimension),
  );
};

/** 为指定坐标轴配置按当轮比例尺按需预解析逐轴候选与可见刻度输入；缺失比例尺（如延迟角色）时返回空刻度而不报错 */
export const resolveCoordinateAxisInputs = (
  scales: Readonly<Partial<Record<DimensionRole, PositionScale>>>,
  guides: ReadonlyArray<IRPlotAxisGuide>,
  axisTicksByRole: Readonly<Partial<Record<DimensionRole, TickSet>>> | undefined,
): Array<InputAxisLayout> => {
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
    const visibleTicks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
    return { guide, candidateTicks, visibleTicks };
  });
};

/** 基于通用 `CoordinateFrame` 计算单条角色坐标轴的纯领域几何布局；缺少对应 `frame.roles[role].scale` 或无可绘内容时返回 `null` */
export const layoutGenericAxis = (
  frame: CoordinateFrame,
  axis: InputAxisLayout,
  {
    logicalRanges,
    fontSize,
    labelGap: configuredLabelGap,
    textMeasurer: measure,
    roleRanges,
  }: GenericAxisLayoutOptions,
): CoordinateAxisLayout | null => {
  const { guide, visibleTicks: ticks } = axis;
  assertNoCartesianOnlyAxisLineGeometry(guide);
  if (guide.placement !== undefined && guide.placement.kind !== AxisPlacementKind.Auto) {
    throw new RetikzPlotError(`plot: "${guide.placement.kind}" axis placement is not supported for custom axes`, {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type, received: guide.placement.kind },
    });
  }
  if (guide.crossing !== undefined && guide.crossing !== false) {
    throw new RetikzPlotError('plot: axis crossing is only supported for cartesian2D axes', {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type },
    });
  }
  if (guide.ticks?.endpoint !== undefined) {
    throw new RetikzPlotError('plot: ticks.endpoint is only supported for cartesian axes', {
      code: RetikzPlotErrorCode.GuideInvalid,
      details: { providerKey: frame.type },
    });
  }

  const dimension = guide.dimension;
  if (!isDimensionRole(dimension)) return null;
  const roleCapability = frame.roles[dimension];
  const scale = roleCapability?.scale;
  if (!scale) return null;

  const tickEntries = ticks.values
    .map((raw, index) => ({ raw, mapped: scale.coordinate(raw), label: ticks.labels[index] ?? String(raw) }))
    .filter(entry => Number.isFinite(entry.mapped));
  if (tickEntries.length === 0) return null;

  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;
  const labelGap = configuredLabelGap ?? DEFAULT_AXIS_LABEL_GAP;

  // 其它角色锚在各自 scale 首刻度（≈ domain 起点）；按规范角色序拼 values 喂 mapRoles → projectPoint
  const roles = coordinateRoleNames(frame.roles);
  const anchorByRole = new Map<DimensionRole, unknown>();
  const mappedAnchorByRole = new Map<DimensionRole, number>();
  for (const role of roles) {
    if (role === guide.dimension) continue;
    const roleScale = frame.roles[role]?.scale;
    const anchorValue = roleScale ? roleScale.ticks().values[0] : 0;
    anchorByRole.set(role, anchorValue);
    const mappedAnchor = roleScale ? roleScale.coordinate(anchorValue) : 0;
    mappedAnchorByRole.set(role, Number.isFinite(mappedAnchor) ? mappedAnchor : 0);
  }

  const valuesAt = (value: unknown): Array<unknown> =>
    roles.map(role => (role === guide.dimension ? value : anchorByRole.get(role)));
  const mappedValuesAt = (mapped: number): Array<number> =>
    roles.map(role => (role === guide.dimension ? mapped : (mappedAnchorByRole.get(role) ?? 0)));

  const projectAt = (value: unknown): Position | null => {
    const mapped = frame.mapRoles(valuesAt(value));
    return mapped === null ? null : frame.projectPoint(mapped);
  };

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
  const [rangeStart, rangeEnd] = roleRanges?.[dimension] ?? logicalRanges[dimension] ?? scale.range();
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

  const projectedTicks = tickEntries.map(entry => projectAt(entry.raw));
  const discreteBaselinePoints = projectedTicks.filter((candidate): candidate is Position => candidate !== null);
  const prevValidProjected: Array<Position | null> = new Array(projectedTicks.length).fill(null);
  const nextValidProjected: Array<Position | null> = new Array(projectedTicks.length).fill(null);
  let lastValid: Position | null = null;
  for (let index = 0; index < projectedTicks.length; index += 1) {
    prevValidProjected[index] = lastValid;
    if (projectedTicks[index] !== null) lastValid = projectedTicks[index];
  }
  let nextValid: Position | null = null;
  for (let index = projectedTicks.length - 1; index >= 0; index -= 1) {
    nextValidProjected[index] = nextValid;
    if (projectedTicks[index] !== null) nextValid = projectedTicks[index];
  }

  // 轴线：优先委托统一坐标线段投影（自动继承闭式优化或默认采样拟合），显式禁用线段投影时回退连续域采样或离散刻度连线
  const baseline: AxisBaselineLayout | undefined = (() => {
    if (axisLineStyle === false) return undefined;
    if (hasMappedRange && canProjectSegment(frame)) {
      const commands = projectCoordinateSegment(frame, {
        from: mappedValuesAt(rangeStart),
        to: mappedValuesAt(rangeEnd),
      });
      return commands === null ? undefined : { commands };
    }
    if (useContinuousRawDomain) {
      const commands = sampleCurveCommands(t => projectAt(lo + span * t));
      return commands === null ? undefined : { commands };
    }
    const commands = pointsToLineCommands(discreteBaselinePoints, false);
    return commands === null ? undefined : { commands };
  })();

  // 刻度与标签优先使用解析切向，其次沿映射空间差分，再退回连续原值差分或相邻刻度向量（单刻度时采用确定性切向）
  const epsilon = span === 0 ? 1 : span * 1e-3;

  const tangentAt = roleCapability.tangentAt;
  const pointAndTangent = (entryIndex: number): [Position, Readonly<Vector2>] | null => {
    const entry = tickEntries[entryIndex];
    if (tangentAt) {
      const mapped = frame.mapRoles(valuesAt(entry.raw));
      if (mapped === null) return null;
      const origin = frame.projectPoint(mapped);
      const tangent = tangentAt(mapped);
      return origin && tangent ? [origin, tangent] : null;
    }

    const point = projectedTicks[entryIndex];
    if (!point) return null;

    const before = frame.projectPoint(mappedValuesAt(entry.mapped - mappedEpsilon)) ?? point;
    const after = frame.projectPoint(mappedValuesAt(entry.mapped + mappedEpsilon)) ?? point;
    const mappedTangent: Vector2 = [after[0] - before[0], after[1] - before[1]];
    if (isNonZeroVector(mappedTangent)) return [point, mappedTangent];

    if (useContinuousRawDomain && typeof entry.raw === 'number') {
      const rawBefore = projectAt(entry.raw - epsilon) ?? point;
      const rawAfter = projectAt(entry.raw + epsilon) ?? point;
      const rawTangent: Vector2 = [rawAfter[0] - rawBefore[0], rawAfter[1] - rawBefore[1]];
      if (isNonZeroVector(rawTangent)) return [point, rawTangent];
    }

    const prev = prevValidProjected[entryIndex] ?? point;
    const next = nextValidProjected[entryIndex] ?? point;
    const chordTangent: Vector2 = [next[0] - prev[0], next[1] - prev[1]];
    return [point, isNonZeroVector(chordTangent) ? chordTangent : DEFAULT_FALLBACK_TANGENT];
  };

  const titlePointAndTangent = (ratio: number): [Position, Readonly<Vector2>] | null => {
    if (tangentAt && hasMappedRange) {
      const mapped = mappedValuesAt(rangeStart + mappedSpan * ratio);
      const origin = frame.projectPoint(mapped);
      const tangent = tangentAt(mapped);
      return origin && tangent ? [origin, tangent] : null;
    }
    if (hasMappedRange) {
      const targetMapped = rangeStart + mappedSpan * ratio;
      const point = frame.projectPoint(mappedValuesAt(targetMapped));
      if (point) {
        const before = frame.projectPoint(mappedValuesAt(targetMapped - mappedEpsilon)) ?? point;
        const after = frame.projectPoint(mappedValuesAt(targetMapped + mappedEpsilon)) ?? point;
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
    if (discreteBaselinePoints.length === 0) return null;
    const clampedIndex = Math.max(
      0,
      Math.min(discreteBaselinePoints.length - 1, Math.round(ratio * (discreteBaselinePoints.length - 1))),
    );
    const point = discreteBaselinePoints[clampedIndex];
    const prev = discreteBaselinePoints[Math.max(0, clampedIndex - 1)];
    const next = discreteBaselinePoints[Math.min(discreteBaselinePoints.length - 1, clampedIndex + 1)];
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
      const unitTangent = vector2.normalize([tangent[0], tangent[1]], [0, 0]);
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
    const resolvedTitle = axisTitleOf(guide);
    if (resolvedTitle === null) return undefined;

    const placementRatio = axisTitlePlacementRatioOf(resolvedTitle.placement);
    const resolved = titlePointAndTangent(placementRatio);
    if (!resolved) return undefined;

    const [point, tangent] = resolved;
    const unitTangent = vector2.normalize([tangent[0], tangent[1]], [0, 0]);
    const normal = vector2.normal(unitTangent);
    const rotate = axisTitleRotationOf(resolvedTitle, undefined, unitTangent);
    const titleStyle = axisTitleTextStyleOf(resolvedTitle, unitTangent);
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
  if (context.axes.length === 0) return [];
  validateCoordinateGuideBatch(
    frame,
    guidesCapability,
    context.axes.map(axis => axis.guide),
  );

  if (guidesCapability?.layoutAxes !== undefined) {
    let layouts: Array<CoordinateAxisLayout | null>;
    try {
      layouts = guidesCapability.layoutAxes(context);
    } catch (cause) {
      if (cause instanceof RetikzPlotError) throw cause;
      throw new RetikzPlotError(`plot: coordinate "${frame.type}" guides.layoutAxes failed`, { cause });
    }
    if (layouts.length !== context.axes.length) {
      throw new RetikzPlotError(
        `plot: coordinate "${frame.type}" guides.layoutAxes returned ${layouts.length} layout(s) for ${context.axes.length} guide(s)`,
      );
    }
    return layouts;
  }

  return context.axes.map(axis => layoutGenericAxis(frame, axis, context));
};
