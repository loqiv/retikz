import type { TextBlockMeasurer } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import { RetikzPlotError } from '../../../../error';
import type { PlotAreaLayout, PlotAreaLayoutContext } from '../../../../geometry';
import { assertNonNegativeMargins } from '../../../../geometry';
import type { IRPlotAxisGuide, IRPlotGuideTextStyle } from '../../../../schemas';
import { AxisPlacementKind } from '../../../../schemas';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../../shared';

/** 按四边留白从整图尺寸扣出可用矩形；任一边非法或扣减后宽高非正时抛出错误 */
export const rectFromInsets = (width: number, height: number, margins: BoundsInsets): BoundsRect => {
  assertNonNegativeMargins(margins);
  const rect: BoundsRect = {
    x: margins.left,
    y: margins.top,
    width: width - margins.left - margins.right,
    height: height - margins.top - margins.bottom,
  };
  if (rect.width <= 0 || rect.height <= 0) {
    throw new RetikzPlotError(
      `plot: margins (left ${margins.left} + right ${margins.right}, top ${margins.top} + bottom ${margins.bottom}) exceed the ${width}×${height} canvas, leaving no plot area`,
    );
  }

  return rect;
};

/** 单遍汇总一组刻度标签的最大宽、最大高与末标签宽，避免重复测量与中间数组分配 */
const measureLabelBand = (
  labels: ReadonlyArray<string>,
  fontSize: number,
  measure: TextBlockMeasurer,
  style: IRPlotGuideTextStyle,
): { maxWidth: number; maxHeight: number; lastWidth: number } => {
  let maxWidth = 0;
  let maxHeight = 0;
  let lastWidth = 0;

  for (const text of labels) {
    const { width, height } = measure(buildGuideTextMeasurement(text, style, fontSize));
    if (width > maxWidth) maxWidth = width;
    if (height > maxHeight) maxHeight = height;
    lastWidth = width;
  }

  return { maxWidth, maxHeight, lastWidth };
};

const axisSideOf = (guide: IRPlotAxisGuide): 'top' | 'right' | 'bottom' | 'left' | 'origin' => {
  if (guide.placement?.kind === AxisPlacementKind.Origin) return 'origin';
  if (guide.placement?.kind === AxisPlacementKind.Side) return guide.placement.side;
  if (guide.placement?.kind === AxisPlacementKind.Edge) {
    const edge = guide.placement.edge;
    if (edge === 'top' || edge === 'right' || edge === 'bottom' || edge === 'left') return edge;
  }
  return guide.dimension === 'x' ? 'bottom' : 'left';
};

/** 根据整图尺寸、坐标轴刻度占位、额外预留与用户边距覆盖计算绘图区矩形和最终四边留白；任一边留白非法或超出画布尺寸时抛出错误 */
export const layoutPlotArea = (context: PlotAreaLayoutContext): PlotAreaLayout => {
  const { width, height } = context.size;
  const fontSize = context.text.fontSize;
  const measure = context.text.measure;
  let top = 0;
  let right = 0;
  let bottom = 0;
  let left = 0;

  for (const axis of context.axes) {
    const side = axisSideOf(axis.guide);
    if (side === 'origin') continue;

    const tickMark = axis.guide.ticks !== undefined && 'mark' in axis.guide.ticks ? axis.guide.ticks.mark : undefined;
    const showTicks = tickMark !== false;
    const tickLength = !showTicks
      ? 0
      : typeof tickMark === 'object' && tickMark.kind === 'line' && tickMark.length !== undefined
        ? tickMark.length
        : axis.guide.ticks !== undefined && 'length' in axis.guide.ticks && axis.guide.ticks.length !== undefined
          ? axis.guide.ticks.length
          : DEFAULT_AXIS_TICK_LENGTH;
    const showLabels = axis.guide.tickLabels !== false;
    const band = showLabels
      ? measureLabelBand(axis.ticks.labels, fontSize, measure, axis.guide.tickLabels || {})
      : { maxWidth: 0, maxHeight: 0, lastWidth: 0 };
    const horizontalGap = showLabels ? DEFAULT_AXIS_LABEL_GAP : 0;

    switch (side) {
      case 'bottom':
        bottom = Math.max(bottom, tickLength + horizontalGap + band.maxHeight);
        right = Math.max(right, band.lastWidth * 0.5);
        break;
      case 'top':
        top = Math.max(top, tickLength + horizontalGap + band.maxHeight);
        right = Math.max(right, band.lastWidth * 0.5);
        break;
      case 'left':
        left = Math.max(left, tickLength + horizontalGap + band.maxWidth);
        top = Math.max(top, band.maxHeight * 0.5);
        break;
      case 'right':
        right = Math.max(right, tickLength + horizontalGap + band.maxWidth);
        top = Math.max(top, band.maxHeight * 0.5);
        break;
    }
  }

  const reserve = context.reserve ?? {};

  // 额外预留叠加在基础轴留白之外，显式 margin 仍逐边覆盖最终结果
  const auto: BoundsInsets = {
    top: top + (reserve.top ?? 0),
    right: right + (reserve.right ?? 0),
    bottom: bottom + (reserve.bottom ?? 0),
    left: left + (reserve.left ?? 0),
  };
  const margins: BoundsInsets = { ...auto, ...context.margin };
  const plotArea = rectFromInsets(width, height, margins);

  return { margins, plotArea };
};
