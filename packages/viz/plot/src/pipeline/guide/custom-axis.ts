import type { IRNode, IRPath, IRScope, IRStep, TextBlockMeasurer } from '@retikz/core';
import { vector2 } from '@retikz/math';
import type { Position, Vector2 } from '@retikz/math';

import type { CoordinateFrame, DimensionRole, LoweredGuide, ProvenanceContext } from '../../contract';
import { RetikzPlotError } from '../../error';
import { resolveGuideTicks, sampleVisibleGuideTicks } from '../../resolve';
import type { IRPlotAxisGuide } from '../../schemas';
import { AxisPlacementKind } from '../../schemas';
import { DEFAULT_AXIS_LABEL_GAP, guideTextMeasurementOf, guideTextSourceProps } from '../../shared';
import type { Segment, TickShapePlacement } from './axis-shared';
import {
  axisLineStyleOf,
  assertNoCartesianOnlyAxisLineGeometry,
  axisTickLengthOf,
  axisTickLineStyleOf,
  axisTitlePlacementRatioOf,
  axisTitleRotateOf,
  shiftedAxisTitlePosition,
  axisTitleTextStyleOf,
  axisTickShapeNodesOf,
  hasAxisTickShape,
  axisTickLabelStyleOf,
  axisTickLabelGapOf,
  axisTitleOf,
  segmentsToPath,
  guideScopeProps,
} from './axis-shared';
import { rotatedLabelSizeOf, rotatedSizeOf, layoutTickLabelNodes } from './tick-label';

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

/** 下沉自定义坐标系的曲线轴；沿 projectRoles 密采样轴线并在刻度法向摆放刻度与标签，缺少对应 roleScale 时返回空且暂不生成网格 */
export const lowerCustomAxis = (
  frame: CoordinateFrame,
  guide: IRPlotAxisGuide,
  fontSize: number,
  context: ProvenanceContext | undefined,
  measure: TextBlockMeasurer,
): LoweredGuide => {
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

  const scale = frame.roleScales?.[guide.dimension];
  if (!scale) return { gridLayer: null, axisLayer: null };

  const candidateTicks = resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
  const ticks = sampleVisibleGuideTicks(candidateTicks, guide.ticks, value => scale.coordinate(value));
  const tickEntries = ticks.values
    .map((raw, index) => ({ raw, mapped: scale.coordinate(raw), label: ticks.labels[index] ?? String(raw) }))
    .filter(entry => Number.isFinite(entry.mapped));
  if (tickEntries.length === 0) return { gridLayer: null, axisLayer: null };

  const tickLength = axisTickLengthOf(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const tickLabelStyle = axisTickLabelStyleOf(guide);
  const showLabels = tickLabelStyle !== false;
  const labelGap = DEFAULT_AXIS_LABEL_GAP;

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

  const numericTicks = tickEntries
    .map(entry => (typeof entry.raw === 'number' && Number.isFinite(entry.raw) ? entry.raw : NaN))
    .filter(Number.isFinite);
  const allNumericTicks = numericTicks.length === tickEntries.length;
  const lo = allNumericTicks ? numericTicks[0] : 0;
  const hi = allNumericTicks ? numericTicks[numericTicks.length - 1] : 0;
  const span = hi - lo;
  const [rangeStart, rangeEnd] = scale.range();

  const axisLineStyle = axisLineStyleOf(guide);
  const tickLineStyle = axisTickLineStyleOf(guide);
  const shapeTickEnabled = hasAxisTickShape(guide);

  // 轴线：优先沿 mapped range 参数密采样（兼顾分类与连续），否则对连续数值采样或连接分类刻度点
  const axisLinePoints: Array<Position> = (() => {
    if (frame.projectMappedRoles !== undefined && Number.isFinite(rangeStart) && Number.isFinite(rangeEnd)) {
      const points: Array<Position> = [];
      for (let i = 0; i <= CUSTOM_AXIS_SAMPLES; i += 1) {
        const mapped = rangeStart + ((rangeEnd - rangeStart) * i) / CUSTOM_AXIS_SAMPLES;
        const point = frame.projectMappedRoles(mappedValuesAt(mapped));
        if (point) points.push(point);
      }
      return points;
    }
    if (allNumericTicks) {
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

  // 刻度与标签优先使用映射后参数的解析切向，缺省使用邻近投影差分或相邻刻度向量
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
      const tangent = frame.tangentAt(guide.dimension, mapped);
      return origin && tangent ? [origin, tangent] : null;
    }

    const point = projectedTicks[entryIndex];
    if (!point) return null;

    if (allNumericTicks && typeof entry.raw === 'number') {
      const before = projectAt(entry.raw - epsilon) ?? point;
      const after = projectAt(entry.raw + epsilon) ?? point;
      return [point, [after[0] - before[0], after[1] - before[1]]];
    }

    const prev =
      projectedTicks
        .slice(0, entryIndex)
        .reverse()
        .find((item): item is Position => item !== null) ?? point;
    const next = projectedTicks.slice(entryIndex + 1).find((item): item is Position => item !== null) ?? point;
    return [point, [next[0] - prev[0], next[1] - prev[1]]];
  };

  const titlePointAndTangent = (ratio: number): [Position, Vector2] | null => {
    if (frame.tangentAt && frame.projectMappedRoles && Number.isFinite(rangeStart) && Number.isFinite(rangeEnd)) {
      const mapped = mappedValuesAt(rangeStart + (rangeEnd - rangeStart) * ratio);
      const origin = frame.projectMappedRoles(mapped);
      const tangent = frame.tangentAt(guide.dimension, mapped);
      return origin && tangent ? [origin, tangent] : null;
    }
    if (allNumericTicks) {
      const value = lo + span * ratio;
      const point = projectAt(value);
      if (!point) return null;
      const before = projectAt(value - epsilon) ?? point;
      const after = projectAt(value + epsilon) ?? point;
      return [point, [after[0] - before[0], after[1] - before[1]]];
    }
    if (axisLinePoints.length === 0) return null;
    const clampedIndex = Math.max(
      0,
      Math.min(axisLinePoints.length - 1, Math.round(ratio * (axisLinePoints.length - 1))),
    );
    const point = axisLinePoints[clampedIndex];
    const prev = axisLinePoints[Math.max(0, clampedIndex - 1)];
    const next = axisLinePoints[Math.min(axisLinePoints.length - 1, clampedIndex + 1)];
    return [point, [next[0] - prev[0], next[1] - prev[1]]];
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
        const size = measure(guideTextMeasurementOf(tick.label, tickLabelStyle, fontSize));
        const offset =
          tickLength + tickLabelGap + (Math.abs(normal[0]) * size.width + Math.abs(normal[1]) * size.height) / 2;
        tickTangents.push(unitTangent);
        tickLabelNodes.push({
          type: 'node',
          position: [point[0] + normal[0] * offset, point[1] + normal[1] * offset],
          text: tick.label,
          ...guideTextSourceProps(tickLabelStyle, fontSize),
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
  const title = axisTitleOf(guide);
  if (title !== null) {
    const placementRatio = axisTitlePlacementRatioOf(title.placement);
    const resolved = titlePointAndTangent(placementRatio);
    if (resolved) {
      const [point, tangent] = resolved;
      const unitTangent = vector2.normalize(tangent, [0, 0]);
      const normal = vector2.normal(unitTangent);
      const rotate = axisTitleRotateOf(title, undefined, unitTangent);
      const titleStyle = axisTitleTextStyleOf(title, unitTangent);
      const titleSize =
        title.text === undefined
          ? { width: 0, height: 0 }
          : rotatedSizeOf(measure(guideTextMeasurementOf(title.text, titleStyle, fontSize)), rotate ?? 0);
      const labelBand = Math.max(
        0,
        ...labels.map(node => {
          const size = rotatedLabelSizeOf(node, fontSize, node.rotate ?? 0, measure);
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
        position: shiftedAxisTitlePosition(basePosition, unitTangent, normal, title.shift),
        text: title.text,
        ...guideTextSourceProps(titleStyle, fontSize),
        ...(rotate !== undefined ? { rotate } : {}),
      });
    }
  }

  const lineChildren: Array<IRPath> = [];
  if (axisLinePath && axisLineStyle !== false)
    lineChildren.push({ ...axisLinePath, style: { ...axisLinePath.style, ...axisLineStyle } });
  const tickPath = tickLineStyle === false ? null : segmentsToPath(tickSegments, tickLineStyle);
  if (tickPath) lineChildren.push(tickPath);
  const tickShapeNodes = shapeTickEnabled ? axisTickShapeNodesOf(guide, tickShapePlacements) : [];
  const axisChildren: Array<IRPath | IRNode> = [...lineChildren, ...tickShapeNodes, ...labels];
  if (axisChildren.length === 0) return { gridLayer: null, axisLayer: null };

  const axisLayer: IRScope = {
    type: 'scope',
    ...guideScopeProps(guide, 'axis', context),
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

  return { gridLayer: null, axisLayer };
};
