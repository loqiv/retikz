import type { IRNode, IRPath, IRScope, IRStep, TextBlockMeasurer } from '@retikz/core';
import { FieldMeasurementType } from '@retikz/data';
import { vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type {
  CoordinateAxisLoweringContext,
  CoordinateFrame,
  CoordinateGridLoweringContext,
  DimensionRole,
  ProvenanceContext,
  TickSet,
} from '../../contract';
import { isDimensionRole } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { Segment, TickShapePlacement } from '../../providers';
import {
  assertNoCartesianOnlyAxisLineGeometry,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  calculateAxisTickLength,
  axisTickLineStyleOf,
  buildAxisTickShapeNodes,
  resolveAxisTitle,
  resolveAxisTitlePlacementRatio,
  calculateAxisTitleRotation,
  resolveAxisTitleTextStyle,
  buildGuideScopeProps,
  hasAxisTickShape,
  layoutTickLabelNodes,
  calculateRotatedLabelSize,
  segmentsToPath,
  calculateShiftedAxisTitlePosition,
} from '../../providers';
import { assertValidGuideDimensions, resolveGuideTicks, sampleVisibleGuideTicks } from '../../resolve';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind } from '../../schemas';
import {
  buildGuideTextMeasurement,
  buildGuideTextSourceProps,
  calculateRotatedBoxSize,
  DEFAULT_AXIS_LABEL_GAP,
} from '../../shared';

/** 把一串屏幕点连成一条折线 Path（move + line steps）；点数 < 2 返回 null */
const polylinePath = (points: ReadonlyArray<Readonly<Position>>): IRPath | null => {
  if (points.length < 2) return null;

  const steps: Array<IRStep> = [
    { type: 'step', kind: 'move', to: [points[0][0], points[0][1]] },
    ...points.slice(1).map((point): IRStep => ({ type: 'step', kind: 'line', to: [point[0], point[1]] })),
  ];

  return { type: 'path', children: steps };
};

/** 自定义坐标系轴线密采样点数（沿投影曲线取样连成轴线） */
const CUSTOM_AXIS_SAMPLES = 40;

type LowerAxisOptions = Readonly<{
  fontSize: number;
  labelGap?: number;
  provenance?: ProvenanceContext;
  measure: TextBlockMeasurer;
  axisTicksByRole?: Partial<Record<DimensionRole, TickSet>>;
}>;

/** 基于通用 `CoordinateFrame` 下沉单条角色坐标轴；沿 `projectRoles` 密采样轴线并在刻度法向摆放刻度与标签，缺少对应 `roleScale` 时返回 `null` */
export const lowerAxis = (
  frame: CoordinateFrame,
  guide: IRPlotAxisGuide,
  { fontSize, labelGap: configuredLabelGap, provenance, measure, axisTicksByRole }: LowerAxisOptions,
): IRScope | null => {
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
  const [rangeStart, rangeEnd] = scale.range();
  const hasMappedRange = Number.isFinite(rangeStart) && Number.isFinite(rangeEnd);
  const mappedSpan = hasMappedRange ? rangeEnd - rangeStart : 0;
  const mappedEpsilon = mappedSpan === 0 ? 1 : mappedSpan * 1e-3;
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
  const axisLinePath = axisLineStyle === false ? null : polylinePath(axisLinePoints);

  // 刻度与标签优先使用解析切向，其次沿映射空间差分，再退回连续原值差分或相邻刻度向量（单刻度时采用确定性切向）
  const epsilon = span === 0 ? 1 : span * 1e-3;
  const projectedTicks = tickEntries.map(entry => projectAt(entry.raw));

  // 该刻度点的位置与切向共享映射后参数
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

  const tickSegments: Array<Segment> = [];
  const tickShapePlacements: Array<TickShapePlacement> = [];
  const tickLabelNodes: Array<IRNode> = [];
  const tickTangents: Array<Vector2> = [];

  if (tickLineStyle !== false || shapeTickEnabled || showLabels) {
    for (const [entryIndex, tick] of tickEntries.entries()) {
      const resolved = pointAndTangent(entryIndex);
      if (!resolved) continue;

      const [point, tangent] = resolved;
      const unitTangent = vector2.normalize(tangent, [0, 0]);
      const normal = vector2.normal(unitTangent);
      if (tickLineStyle !== false) {
        tickSegments.push([point, [point[0] + normal[0] * tickLength, point[1] + normal[1] * tickLength]]);
      }
      if (shapeTickEnabled) {
        tickShapePlacements.push({ point, normal, tangent: unitTangent });
      }
      if (showLabels) {
        const size = measure(buildGuideTextMeasurement(tick.label, tickLabelStyle, fontSize));
        const offset =
          tickLength + tickLabelGap + (Math.abs(normal[0]) * size.width + Math.abs(normal[1]) * size.height) / 2;
        tickTangents.push(unitTangent);
        tickLabelNodes.push({
          type: 'node',
          position: [point[0] + normal[0] * offset, point[1] + normal[1] * offset],
          text: tick.label,
          ...buildGuideTextSourceProps(tickLabelStyle, fontSize),
        });
      }
    }
  }

  const labels: Array<IRNode> = layoutTickLabelNodes(guide, tickLabelNodes, {
    fontSize,
    textMeasurer: measure,
    mode: 'generic',
    axis: 'both',
    tickTangents,
  });
  const title = resolveAxisTitle(guide);
  if (title !== null) {
    const placementRatio = resolveAxisTitlePlacementRatio(title.placement);
    const resolved = titlePointAndTangent(placementRatio);
    if (resolved) {
      const [point, tangent] = resolved;
      const unitTangent = vector2.normalize(tangent, [0, 0]);
      const normal = vector2.normal(unitTangent);
      const rotate = calculateAxisTitleRotation(title, undefined, unitTangent);
      const titleStyle = resolveAxisTitleTextStyle(title, unitTangent);
      const titleSize =
        title.text === undefined
          ? { width: 0, height: 0 }
          : calculateRotatedBoxSize(measure(buildGuideTextMeasurement(title.text, titleStyle, fontSize)), rotate ?? 0);
      const labelBand = Math.max(
        0,
        ...labels.map(node => {
          const size = calculateRotatedLabelSize(node, fontSize, node.rotate ?? 0, measure);
          return Math.abs(normal[0]) * size.width + Math.abs(normal[1]) * size.height;
        }),
      );
      const offset =
        tickLength +
        tickLabelGap +
        labelBand +
        (title.padding ?? labelGap) +
        (Math.abs(normal[0]) * titleSize.width + Math.abs(normal[1]) * titleSize.height) / 2;
      const basePosition: Position = [point[0] + normal[0] * offset, point[1] + normal[1] * offset];
      labels.push({
        type: 'node',
        position: calculateShiftedAxisTitlePosition(basePosition, unitTangent, normal, title.shift),
        text: title.text,
        ...buildGuideTextSourceProps(titleStyle, fontSize),
        ...(rotate !== undefined ? { rotate } : {}),
      });
    }
  }

  const lineChildren: Array<IRPath> = [];
  if (axisLinePath && axisLineStyle !== false)
    lineChildren.push({ ...axisLinePath, style: { ...axisLinePath.style, ...axisLineStyle } });
  const tickPath = tickLineStyle === false ? null : segmentsToPath(tickSegments, tickLineStyle);
  if (tickPath) lineChildren.push(tickPath);
  const tickShapeNodes = shapeTickEnabled ? buildAxisTickShapeNodes(guide, tickShapePlacements) : [];
  const axisChildren: Array<IRPath | IRNode> = [...lineChildren, ...tickShapeNodes, ...labels];
  if (axisChildren.length === 0) return null;

  return {
    type: 'scope',
    ...buildGuideScopeProps(guide, 'axis', provenance),
    children: axisChildren,
    defaults: {
      path: {
        style: { stroke: 'currentColor' },
      },
      node: {
        style: { stroke: 'none', fill: 'none' },
        layout: { padding: 0 },
      },
    },
  };
};

/** 使用坐标帧专属 `lowerAxis` 或通用曲轴回退批量下沉坐标轴图层（与 `guides` 一一对应，空轴为 `null`） */
export const lowerCoordinateAxis = (
  frame: CoordinateFrame,
  context: CoordinateAxisLoweringContext,
): Array<IRScope | null> => {
  if (context.guides.length === 0) return [];
  assertValidGuideDimensions(frame.type, frame.roles, context.guides);
  if (frame.lowerAxis !== undefined) return frame.lowerAxis(context);

  return context.guides.map(guide =>
    lowerAxis(frame, guide, {
      fontSize: context.fontSize,
      labelGap: context.labelGap,
      provenance: context.provenance,
      measure: context.textMeasurer,
      axisTicksByRole: context.axisTicksByRole,
    }),
  );
};

/** 使用坐标帧专属 `lowerGrid` 批量下沉网格图层；未声明 `lowerGrid` 且作者显式开启并派发到当前帧的 `guide.grid` 时抛出错误 */
export const lowerCoordinateGrid = (
  frame: CoordinateFrame,
  context: CoordinateGridLoweringContext,
  options?: Readonly<{ shouldRejectGrid?: (guide: IRPlotAxisGuide) => boolean }>,
): Array<IRScope> => {
  if (context.guides.length === 0) return [];
  assertValidGuideDimensions(frame.type, frame.roles, context.guides);
  if (frame.lowerGrid !== undefined) return frame.lowerGrid(context);

  const shouldRejectGrid = options?.shouldRejectGrid ?? (guide => guide.grid !== undefined && guide.grid !== false);
  for (const guide of context.guides) {
    if (shouldRejectGrid(guide)) {
      throw new RetikzPlotError(
        'plot: custom coordinate frame does not render grid lines; provide lowerGrid on CoordinateFrame or disable guide.grid',
      );
    }
  }

  return [];
};
