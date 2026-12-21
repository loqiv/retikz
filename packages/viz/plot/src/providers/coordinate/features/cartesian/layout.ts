import type { TextBlockMeasurer } from '@retikz/core';
import type { BoundsInsets, BoundsRect } from '@retikz/math';

import { RetikzPlotError } from '../../../../error';
import type { IRPlotGuideTextStyle } from '../../../../schemas';
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH, guideTextMeasurementOf } from '../../../../shared';
import type { PlotAreaLayout, PlotAreaLayoutContext } from './types';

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
    const { width, height } = measure(guideTextMeasurementOf(text, style, fontSize));
    if (width > maxWidth) maxWidth = width;
    if (height > maxHeight) maxHeight = height;
    lastWidth = width;
  }

  return { maxWidth, maxHeight, lastWidth };
};

/** 根据整图尺寸、坐标轴刻度占位、额外预留与用户边距覆盖计算绘图区矩形和最终四边留白；任一边留白非法或超出画布尺寸时抛出错误 */
export const layoutPlotArea = (context: PlotAreaLayoutContext): PlotAreaLayout => {
  const { width, height } = context.size;
  const xAxis = context.axes.find(axis => axis.guide.dimension === 'x');
  const yAxis = context.axes.find(axis => axis.guide.dimension === 'y');
  const fontSize = context.text.fontSize;
  const measure = context.text.measure;
  const xBand =
    xAxis !== undefined
      ? measureLabelBand(xAxis.ticks.labels, fontSize, measure, xAxis.guide.tickLabels || {})
      : { maxWidth: 0, maxHeight: 0, lastWidth: 0 };
  const yBand =
    yAxis !== undefined
      ? measureLabelBand(yAxis.ticks.labels, fontSize, measure, yAxis.guide.tickLabels || {})
      : { maxWidth: 0, maxHeight: 0, lastWidth: 0 };
  const reserve = context.reserve ?? {};

  // 额外预留叠加在基础轴留白之外，显式 margin 仍逐边覆盖最终结果
  const auto: BoundsInsets = {
    top: (yAxis !== undefined ? yBand.maxHeight * 0.5 : 0) + (reserve.top ?? 0),
    right: (xAxis !== undefined ? xBand.lastWidth * 0.5 : 0) + (reserve.right ?? 0),
    bottom:
      (xAxis !== undefined ? DEFAULT_AXIS_TICK_LENGTH + DEFAULT_AXIS_LABEL_GAP + xBand.maxHeight : 0) +
      (reserve.bottom ?? 0),
    left:
      (yAxis !== undefined ? DEFAULT_AXIS_TICK_LENGTH + DEFAULT_AXIS_LABEL_GAP + yBand.maxWidth : 0) +
      (reserve.left ?? 0),
  };
  const margins: BoundsInsets = { ...auto, ...context.margin };

  // 用户 margin 可能传入 NaN / 负值——会一路污染出坏坐标，逐边校验有限非负（与 width/height 入口校验同思路）
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const value = margins[side];
    if (!Number.isFinite(value) || value < 0) {
      throw new RetikzPlotError(`plot: margin.${side} must be a non-negative finite number, got ${value}`);
    }
  }

  const plotArea: BoundsRect = {
    x: margins.left,
    y: margins.top,
    width: width - margins.left - margins.right,
    height: height - margins.top - margins.bottom,
  };
  if (plotArea.width <= 0 || plotArea.height <= 0) {
    throw new RetikzPlotError(
      `plot: margins (left ${margins.left} + right ${margins.right}, top ${margins.top} + bottom ${margins.bottom}) exceed the ${width}×${height} canvas, leaving no plot area`,
    );
  }

  return { margins, plotArea };
};
