import type { IRPathArrow } from '@retikz/core';
import { pathLabelPositionRatioOf } from '@retikz/core';
import type { IRDataScalarValue } from '@retikz/data';
import type { Position, Vector2 } from '@retikz/math';

import type {
  AxisGeometry,
  AxisPointFrame,
  AxisTextLayout,
  AxisTickLabelLayoutDescriptor,
  AxisTickShapePlacement,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  PositionScale,
  TickSet,
} from '../../../contract';
import { calculateRotatedBoxSize, normalHalfExtentOf } from '../../../geometry';
import type { IRPlotAxisCrossing, IRPlotAxisGuide } from '../../../schemas';
import {
  AxisCrossingCorner,
  AxisCrossingLabelPolicy,
  AxisCrossingTickPolicy,
  AxisTickEndpointAffect,
} from '../../../schemas';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP } from '../../../shared';
import type { Segment } from './config';
import {
  axisLineConfigOf,
  axisLineStyleOf,
  axisTickLabelGapOf,
  axisTickLabelStyleOf,
  axisTickLineStyleOf,
  axisTitleOf,
  axisTitleRotationOf,
  axisTitleTextStyleOf,
  calculateAxisTickLength,
  calculateShiftedAxisTitlePosition,
  finalizeAxisLayout,
  hasAxisTickShape,
} from './config';
import type { AxisTickLabelItem } from './tick-labels';
import { fixedAxisTickLabelRotationOf, layoutTickLabels } from './tick-labels';

const CROSSING_CORNER_VECTOR = {
  [AxisCrossingCorner.TopLeft]: [-1, -1],
  [AxisCrossingCorner.TopRight]: [1, -1],
  [AxisCrossingCorner.BottomRight]: [1, 1],
  [AxisCrossingCorner.BottomLeft]: [-1, 1],
} as const satisfies Record<AxisCrossingCorner, Readonly<Vector2>>;

type AxisAssemblyContext = Pick<CoordinateAxisLayoutContext, 'fontSize' | 'labelGap' | 'textMeasurer'>;

const crossingAt = (guide: IRPlotAxisGuide, value: IRDataScalarValue): IRPlotAxisCrossing | undefined => {
  const crossing = guide.crossing;
  if (!crossing) return undefined;
  const target = crossing.value ?? 0;
  const matches =
    typeof target === 'number' && typeof value === 'number'
      ? Math.abs(target - value) <= 1e-6
      : String(target) === String(value);
  return matches ? crossing : undefined;
};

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
    const box = calculateRotatedBoxSize(size, rotate ?? 0);
    const distance = (position[0] - point[0]) * normal[0] + (position[1] - point[1]) * normal[1];
    band = Math.max(band, Math.max(0, distance) + normalHalfExtentOf(normal, box.width, box.height));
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
  const style = axisTitleTextStyleOf(title, tangent);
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
  const shapes = hasAxisTickShape(guide);
  const style = axisTickLabelStyleOf(guide);
  const endpoint = guide.ticks?.endpoint;
  const endpointDistance =
    endpoint === false || endpoint?.hideWhenArrow === false ? undefined : (endpoint?.distance ?? tickLength + 6);
  const hideEndpointLabels = endpoint !== false && endpoint?.affect === AxisTickEndpointAffect.MarkAndLabel;
  const descriptor: AxisTickLabelLayoutDescriptor = geometry.tickLabelDescriptor ?? { mode: 'generic', axis: 'both' };
  const tickLines: Array<Segment> = [];
  const tickShapes: Array<AxisTickShapePlacement> = [];
  const labels: Array<AxisTickLabelItem> = [];
  const cornerLabels: Array<AxisTickLabelItem> = [];

  // 自定义轴可以只投影基线和标题，刻度必须有实际角色比例尺
  if (scale !== undefined && (lines || shapes || style !== false)) {
    for (const [index, value] of ticks.values.entries()) {
      const mapped = scale.map(value);
      if (!Number.isFinite(mapped)) continue;
      const frame = geometry.sampleAt(mapped);
      if (frame === null) continue;

      const { point, normal, tangent, uprightTangent, tickShapeTangent } = frame;
      const crossing = geometry.allowCrossing ? crossingAt(guide, value) : undefined;
      const hideEndpoint =
        endpointDistance !== undefined &&
        shouldHideEndpointTickMark(point, geometry.endpoints, baseline?.arrow, endpointDistance);
      if (!hideEndpoint && crossing?.tick !== AxisCrossingTickPolicy.Hide) {
        if (lines) tickLines.push([point, offsetPoint(frame, tickLength)]);
        if (shapes) tickShapes.push({ point, tangent: tickShapeTangent ?? tangent, normal });
      }

      if (style === false || crossing?.label === AxisCrossingLabelPolicy.Hide) continue;
      if (hideEndpoint && hideEndpointLabels) continue;

      const label = ticks.labels[index] ?? String(value);
      const size = textMeasurer(buildGuideTextMeasurement(label, style, fontSize));
      let position: Position;
      let textAlign = style.textAlign;
      const corner = crossing?.label === AxisCrossingLabelPolicy.Corner;
      if (corner) {
        const vector = CROSSING_CORNER_VECTOR[crossing.corner ?? AxisCrossingCorner.BottomLeft];
        const distance = tickLength + tickLabelGap + fontSize / 2;
        position = [point[0] + vector[0] * distance, point[1] + vector[1] * distance];
      } else if (geometry.placeTickLabel) {
        const placement = geometry.placeTickLabel({ frame, size, tickLength, tickLabelGap });
        position = placement.position;
        textAlign ??= placement.textAlign;
      } else {
        const box = descriptor.preRotateLabelSupport
          ? calculateRotatedBoxSize(size, fixedAxisTickLabelRotationOf(guide, uprightTangent ?? tangent) ?? 0)
          : size;
        position = offsetPoint(frame, tickLength + tickLabelGap + normalHalfExtentOf(normal, box.width, box.height));
      }

      const items = corner ? cornerLabels : labels;
      items.push({
        frame,
        text: label,
        position,
        size,
        ...(corner && style.rotate !== undefined ? { rotate: style.rotate } : {}),
        ...(textAlign !== undefined ? { textAlign } : {}),
      });
    }
  }

  const visible = layoutTickLabels(guide, labels, descriptor).concat(cornerLabels);
  const title = layoutAxisTitle(guide, geometry, visible, tickLength, context);
  return finalizeAxisLayout({
    ...(baseline !== undefined ? { baseline } : {}),
    ...(tickLines.length > 0 ? { tickLines } : {}),
    ...(tickShapes.length > 0 ? { tickShapes } : {}),
    tickLabels: visible.map(({ frame: _frame, ...label }) => label),
    ...(title !== undefined ? { title } : {}),
  });
};
