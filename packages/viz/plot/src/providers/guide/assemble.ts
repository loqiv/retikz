import type { IRPathArrow, IRTextBlock, TextBlockMetrics } from '@retikz/core';
import { pathLabelPositionRatioOf } from '@retikz/core';
import { isJsonStructurallyEqual } from '@retikz/foundation';
import type { Position, Vector2 } from '@retikz/math';

import type {
  AxisGeometry,
  AxisPointFrame,
  AxisTextLayout,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  PositionScale,
  TickSet,
} from '../../contract';
import { calculateRotatedBoxSize, calculateRotatedNormalSpan, normalHalfExtentOf } from '../../geometry';
import type { IRPlotAxisGuide } from '../../schemas';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP } from '../../shared';
import type { Segment } from './config';
import {
  axisLineConfigOf,
  axisLineStyleOf,
  axisShapeTickMarkOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  axisTitleOf,
  axisTitleRotationOf,
  axisTitleTextStyleOf,
  calculateAxisTickLength,
  calculateShiftedAxisTitlePosition,
  finalizeAxisLayout,
  shapeTickMarkNormalExtentOf,
} from './config';
import type { AxisTickLabelInput, AxisTickLabelItem } from './tick-labels';
import { layoutTickLabels } from './tick-labels';

const CROSSING_PARAM_EPS = 1e-4;
const CROSSING_POINT_EPS = 1e-3;

/** 单个直线轴几何交点的自动避让指令 */
export type AxisCrossingDirective = Readonly<{
  /** 两轴在屏幕坐标系中的真实交点 */
  point: Position;
  /** 本轴与对向轴的外法向对；存在时将该交点刻度标签摆放到外法向象限角 */
  cornerNormals?: readonly [Readonly<Vector2>, Readonly<Vector2>];
  /** 为 `true` 时隐藏该轴在此交点处的刻度标签 */
  hideLabel: boolean;
}>;

/** 参与同视图直线轴交点检测的候选轴信息 */
export type AxisCrossingCandidate = Readonly<{
  guide: IRPlotAxisGuide;
  ticks: TickSet;
  scale: PositionScale | undefined;
  geometry: AxisGeometry;
}>;

type AxisAssemblyContext = Pick<CoordinateAxisLayoutContext, 'fontSize' | 'labelGap' | 'textMeasurer'> &
  Readonly<{
    /** 留白试算跳过未消费标题时传 `false`；默认 `true` */
    includeTitle?: boolean;
    /** 单次坐标布局试算内跨轮复用的基线刻度标签测量缓存 */
    baselineMeasureCache?: Map<string, TextBlockMetrics>;
    /** 同视图多轴交点自动检测得到的当前轴避让指令 */
    crossings?: ReadonlyArray<AxisCrossingDirective>;
  }>;

const pointsMatch = (a: Position, b: Position): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= CROSSING_POINT_EPS;

const doesNormalCollideWithAxis = (
  normal: Readonly<Vector2>,
  otherUnit: Readonly<Vector2>,
  otherParam: number,
): boolean => {
  const dot = normal[0] * otherUnit[0] + normal[1] * otherUnit[1];
  return (
    (dot > CROSSING_PARAM_EPS && otherParam < 1 - CROSSING_PARAM_EPS) ||
    (dot < -CROSSING_PARAM_EPS && otherParam > CROSSING_PARAM_EPS)
  );
};

const findTickLabelAtPoint = (candidate: AxisCrossingCandidate, point: Position): IRTextBlock | undefined => {
  const { guide, ticks, scale, geometry } = candidate;
  if (scale === undefined || axisTickLabelStyleOf(guide) === false) return undefined;
  for (const [index, value] of ticks.values.entries()) {
    const mapped = scale.map(value);
    if (!Number.isFinite(mapped)) continue;
    const frame = geometry.sampleAt(mapped);
    if (frame !== null && pointsMatch(frame.point, point)) return ticks.labels[index] ?? String(value);
  }
  return undefined;
};

/** 基于同视图已投影直线轴的真实几何交点，自动生成交点刻度隐藏、重复标签去重与象限角定位指令 */
export const detectAxisCrossings = (
  candidates: ReadonlyArray<AxisCrossingCandidate | null>,
): Array<Array<AxisCrossingDirective>> => {
  const directives: Array<Array<AxisCrossingDirective>> = candidates.map(() => []);
  if (candidates.length < 2) return directives;

  const segments = candidates.map(candidate => {
    if (
      candidate === null ||
      !candidate.geometry.straight ||
      candidate.geometry.baseline === null ||
      axisLineStyleOf(candidate.guide) === false
    ) {
      return null;
    }
    const [p0, p1] = candidate.geometry.endpoints;
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const len = Math.hypot(dx, dy);
    if (len <= 1e-6) return null;
    const normal = candidate.geometry.sampleAtRatio(0.5)?.normal;
    if (normal === undefined) return null;
    return {
      candidate,
      p0,
      delta: [dx, dy] as const,
      unit: [dx / len, dy / len] as const,
      normal,
    };
  });

  const claimedCornerPoints: Array<Position> = [];
  const isCornerClaimed = (point: Position): boolean => claimedCornerPoints.some(p => pointsMatch(p, point));
  const pushDirective = (axisIndex: number, next: AxisCrossingDirective): void => {
    const list = directives[axisIndex];
    const existingIndex = list.findIndex(item => pointsMatch(item.point, next.point));
    if (existingIndex < 0) {
      list.push(next);
    } else if (next.hideLabel && !list[existingIndex].hideLabel) {
      list[existingIndex] = { point: list[existingIndex].point, hideLabel: true };
    }
  };
  const applySingleSideCrossing = (
    collidingIndex: number,
    collidingNormal: Readonly<Vector2>,
    otherNormal: Readonly<Vector2>,
    collidingLabel: IRTextBlock | undefined,
    otherLabel: IRTextBlock | undefined,
    point: Position,
  ): void => {
    if (otherLabel !== undefined) {
      pushDirective(collidingIndex, { point, hideLabel: true });
    } else if (collidingLabel !== undefined && !isCornerClaimed(point)) {
      claimedCornerPoints.push(point);
      pushDirective(collidingIndex, { point, cornerNormals: [collidingNormal, otherNormal], hideLabel: false });
    } else {
      pushDirective(collidingIndex, { point, hideLabel: collidingLabel !== undefined });
    }
  };

  for (let i = 0; i < segments.length; i += 1) {
    const segA = segments[i];
    if (segA === null) continue;
    for (let j = i + 1; j < segments.length; j += 1) {
      const segB = segments[j];
      if (segB === null) continue;

      const denom = segA.delta[0] * segB.delta[1] - segA.delta[1] * segB.delta[0];
      if (Math.abs(denom) <= 1e-6) continue;
      const diffX = segB.p0[0] - segA.p0[0];
      const diffY = segB.p0[1] - segA.p0[1];
      const tA = (diffX * segB.delta[1] - diffY * segB.delta[0]) / denom;
      const tB = (diffX * segA.delta[1] - diffY * segA.delta[0]) / denom;
      if (
        tA < -CROSSING_PARAM_EPS ||
        tA > 1 + CROSSING_PARAM_EPS ||
        tB < -CROSSING_PARAM_EPS ||
        tB > 1 + CROSSING_PARAM_EPS
      ) {
        continue;
      }

      const collidesA = doesNormalCollideWithAxis(segA.normal, segB.unit, tB);
      const collidesB = doesNormalCollideWithAxis(segB.normal, segA.unit, tA);
      if (!collidesA && !collidesB) continue;

      const point: Position = [segA.p0[0] + tA * segA.delta[0], segA.p0[1] + tA * segA.delta[1]];
      const labelA = findTickLabelAtPoint(segA.candidate, point);
      const labelB = findTickLabelAtPoint(segB.candidate, point);

      if (collidesA && collidesB) {
        if (labelA !== undefined && labelB !== undefined) {
          if (isJsonStructurallyEqual(labelA, labelB) && !isCornerClaimed(point)) {
            claimedCornerPoints.push(point);
            pushDirective(i, { point, cornerNormals: [segA.normal, segB.normal], hideLabel: false });
            pushDirective(j, { point, hideLabel: true });
          } else {
            pushDirective(i, { point, hideLabel: true });
            pushDirective(j, { point, hideLabel: true });
          }
        } else if (labelA !== undefined) {
          if (!isCornerClaimed(point)) {
            claimedCornerPoints.push(point);
            pushDirective(i, { point, cornerNormals: [segA.normal, segB.normal], hideLabel: false });
          } else {
            pushDirective(i, { point, hideLabel: true });
          }
          pushDirective(j, { point, hideLabel: false });
        } else if (labelB !== undefined) {
          pushDirective(i, { point, hideLabel: false });
          if (!isCornerClaimed(point)) {
            claimedCornerPoints.push(point);
            pushDirective(j, { point, cornerNormals: [segB.normal, segA.normal], hideLabel: false });
          } else {
            pushDirective(j, { point, hideLabel: true });
          }
        } else {
          pushDirective(i, { point, hideLabel: false });
          pushDirective(j, { point, hideLabel: false });
        }
      } else if (collidesA) {
        applySingleSideCrossing(i, segA.normal, segB.normal, labelA, labelB, point);
      } else {
        applySingleSideCrossing(j, segB.normal, segA.normal, labelB, labelA, point);
      }
    }
  }

  return directives;
};

const crossingAtPoint = (
  crossings: ReadonlyArray<AxisCrossingDirective> | undefined,
  point: Position,
): AxisCrossingDirective | undefined => crossings?.find(item => pointsMatch(item.point, point));

const axisLineArrowsOf = (guide: IRPlotAxisGuide): IRPathArrow | undefined => {
  const source = axisLineConfigOf(guide)?.arrow;
  if (source === undefined) return undefined;
  const arrow: IRPathArrow = {};
  if (source.negative !== undefined && source.negative !== false) {
    arrow.start = source.negative === true ? {} : source.negative;
  }
  if (source.positive !== undefined && source.positive !== false) {
    arrow.end = source.positive === true ? {} : source.positive;
  }
  return arrow;
};

const shouldHideEndpointTickMark = (
  point: Position,
  endpoints: AxisGeometry['endpoints'],
  arrow: IRPathArrow | undefined,
  distance: number,
): boolean => {
  if (!endpoints || !arrow) return false;
  const [negative, positive] = endpoints;
  return (
    (arrow.start !== undefined && Math.hypot(point[0] - negative[0], point[1] - negative[1]) <= distance) ||
    (arrow.end !== undefined && Math.hypot(point[0] - positive[0], point[1] - positive[1]) <= distance)
  );
};

const offsetPoint = ({ point, normal }: AxisPointFrame, distance: number): Position => [
  point[0] + normal[0] * distance,
  point[1] + normal[1] * distance,
];

const labelBandOf = (labels: ReadonlyArray<AxisTickLabelItem>): number => {
  let band = 0;
  for (const {
    frame: { point, normal },
    position,
    size,
    rotate,
  } of labels) {
    const distance = (position[0] - point[0]) * normal[0] + (position[1] - point[1]) * normal[1];
    const halfNormalSpan = calculateRotatedNormalSpan(size, rotate ?? 0, normal) / 2;
    band = Math.max(band, Math.max(0, distance) + halfNormalSpan);
  }
  return band;
};

const layoutAxisTitle = (
  guide: IRPlotAxisGuide,
  geometry: AxisGeometry,
  labels: ReadonlyArray<AxisTickLabelItem>,
  tickLength: number,
  { fontSize, labelGap, textMeasurer }: AxisAssemblyContext,
): AxisTextLayout | undefined => {
  const title = axisTitleOf(guide);
  if (title === null) return undefined;
  const frame = geometry.sampleAtRatio(pathLabelPositionRatioOf(title.placement));
  if (frame === null) return undefined;

  const { tangent, uprightTangent, normal } = frame;
  const rotate = axisTitleRotationOf(title, geometry.titleFallbackRotation, uprightTangent ?? tangent);
  const style = axisTitleTextStyleOf(title);
  const size = textMeasurer(buildGuideTextMeasurement(title.text, style, fontSize));
  const box = calculateRotatedBoxSize(size, rotate ?? 0);
  const padding = title.padding ?? labelGap ?? DEFAULT_AXIS_LABEL_GAP;
  const offset =
    Math.max(tickLength, labelBandOf(labels)) + padding + normalHalfExtentOf(normal, box.width, box.height);
  return {
    text: title.text,
    position: calculateShiftedAxisTitlePosition(offsetPoint(frame, offset), tangent, normal, title.shift),
    size,
    ...(rotate !== undefined ? { rotate } : {}),
    ...(style.textAlign !== undefined ? { textAlign: style.textAlign } : {}),
  };
};

/** 留白收敛与最终布局共用同一套刻度、标签和标题组装逻辑 */
export const assembleAxisLayout = (
  guide: IRPlotAxisGuide,
  ticks: TickSet,
  scale: PositionScale | undefined,
  geometry: AxisGeometry,
  context: AxisAssemblyContext,
): CoordinateAxisLayout | null => {
  const { fontSize, textMeasurer } = context;
  const arrow = axisLineArrowsOf(guide);
  const baseline =
    geometry.baseline === null || axisLineStyleOf(guide) === false
      ? undefined
      : { commands: geometry.baseline, ...(arrow !== undefined ? { arrow } : {}) };
  const tickLength = calculateAxisTickLength(guide);
  const tickLabelGap = axisTickLabelGapOf(guide);
  const lines = axisTickLineStyleOf(guide) !== false;
  const shapeMark = axisShapeTickMarkOf(guide);
  const shapes = shapeMark !== null;
  const style = axisTickLabelStyleOf(guide);
  const endpointDistance = tickLength + 6;
  const tickLines: Array<Segment> = [];
  const tickShapes: Array<AxisTickShapePlacement> = [];
  const labelInputs: Array<AxisTickLabelInput> = [];
  const cornerLabels: Array<AxisTickLabelItem> = [];
  let effectiveMaxTickLength = shapes ? 0 : tickLength;

  // 自定义轴可以只投影基线和标题，刻度必须有实际角色比例尺
  if (scale !== undefined && (lines || shapes || style !== false)) {
    for (const [index, value] of ticks.values.entries()) {
      const mapped = scale.map(value);
      if (!Number.isFinite(mapped)) continue;
      const frame = geometry.sampleAt(mapped);
      if (frame === null) continue;

      const { point, normal, tangent, tickShapeTangent } = frame;
      const crossing = crossingAtPoint(context.crossings, point);
      const hideEndpoint = shouldHideEndpointTickMark(point, geometry.endpoints, baseline?.arrow, endpointDistance);
      const shapePlacement: AxisTickShapePlacement | undefined = shapes
        ? { point, tangent: tickShapeTangent ?? tangent, normal }
        : undefined;
      const itemTickLength =
        shapeMark !== null && shapePlacement !== undefined
          ? shapeTickMarkNormalExtentOf(shapeMark, shapePlacement)
          : tickLength;
      if (!hideEndpoint && crossing === undefined) {
        if (lines) tickLines.push([point, offsetPoint(frame, tickLength)]);
        if (shapePlacement !== undefined) {
          tickShapes.push(shapePlacement);
          if (itemTickLength > effectiveMaxTickLength) effectiveMaxTickLength = itemTickLength;
        }
      }

      if (style === false || crossing?.hideLabel) continue;

      const label = ticks.labels[index] ?? String(value);
      const cacheKey =
        context.baselineMeasureCache !== undefined
          ? typeof label === 'string'
            ? label
            : JSON.stringify(label)
          : undefined;
      let size = cacheKey !== undefined ? context.baselineMeasureCache?.get(cacheKey) : undefined;
      if (size === undefined) {
        size = textMeasurer(buildGuideTextMeasurement(label, style, fontSize));
        if (cacheKey !== undefined) context.baselineMeasureCache?.set(cacheKey, size);
      }
      if (crossing?.cornerNormals !== undefined) {
        const [normalA, normalB] = crossing.cornerNormals;
        const box = calculateRotatedBoxSize(size, style.rotate ?? 0);
        const offsetA = itemTickLength + tickLabelGap + normalHalfExtentOf(normalA, box.width, box.height);
        const offsetB = itemTickLength + tickLabelGap + normalHalfExtentOf(normalB, box.width, box.height);
        cornerLabels.push({
          frame,
          tickIndex: index,
          text: label,
          position: [
            point[0] + normalA[0] * offsetA + normalB[0] * offsetB,
            point[1] + normalA[1] * offsetA + normalB[1] * offsetB,
          ],
          size,
          ...(style.rotate !== undefined ? { rotate: style.rotate } : {}),
          ...(style.textAlign !== undefined ? { textAlign: style.textAlign } : {}),
        });
      } else {
        labelInputs.push({ frame, mapped, tickIndex: index, text: label, size, tickLength: itemTickLength });
      }
    }
  }

  const laidOutLabels =
    style === false
      ? []
      : layoutTickLabels(labelInputs, {
          guide,
          geometry,
          baseStyle: style,
          tickLength: effectiveMaxTickLength,
          tickLabelGap,
          fontSize,
          textMeasurer,
        });
  const visible =
    cornerLabels.length === 0
      ? laidOutLabels
      : laidOutLabels.concat(cornerLabels).sort((a, b) => a.tickIndex - b.tickIndex);
  const title =
    context.includeTitle === false
      ? undefined
      : layoutAxisTitle(guide, geometry, visible, effectiveMaxTickLength, context);
  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines.length > 0 ? { tickLines } : {}),
    ...(tickShapes.length > 0 ? { tickShapes } : {}),
    tickLabels: visible.map(({ frame: _frame, tickIndex: _tickIndex, ...label }) => label),
    ...(title !== undefined ? { title } : {}),
  });
};
