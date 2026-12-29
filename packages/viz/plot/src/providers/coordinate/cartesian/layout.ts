import type { TextBlockMeasurer } from '@retikz/core';
import type { AxisAlignedBounds, BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';
import { mergeBounds } from '@retikz/math';

import type {
  AxisTextLayout,
  CoordinateAxisLayout,
  CoordinateLayout,
  CoordinateLayoutContext,
  InputAxisLayout,
  PositionScale,
  TickSet,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import {
  addMarginReserve,
  assertNonNegativeMargins,
  calculateAxisTextBounds,
  calculateRotatedBoxSize,
  calculateUnitDirection,
} from '../../../geometry';
import type { Cartesian1DDirection, IRPlotAxisGuide, IRPlotGuideTextStyle } from '../../../schemas';
import {
  AxisPlacementKind,
  AxisTickLabelOrientation,
  Cartesian1DDirectionKeyword,
  Cartesian1DSchema,
} from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { buildGuideTextMeasurement, DEFAULT_AXIS_LABEL_GAP } from '../../../shared';
import { calculateAxisTickLength } from '../_shared';
import { layoutCartesian1DAxis, layoutCartesianAxis } from './axis';
import { createCartesian1DCoordinate } from './frame';
import type { Cartesian1DGuideContext, CartesianGuideContext, PlotAreaLayout, PlotAreaLayoutContext } from './types';

const EMPTY_TICKS: TickSet = { values: [], labels: [] };

/** tick label 视觉外延反馈到 plotArea 的最大收敛轮数 */
const MAX_GUIDE_LAYOUT_PASSES = 3;

/** 一维居中内接坐标轴文本外延反馈的最大收敛轮数 */
const MAX_1D_GUIDE_LAYOUT_PASSES = 6;

const DEFAULT_CARTESIAN_1D_DIRECTION = Cartesian1DSchema.shape.direction.parse(undefined);

/** 单条已缓存的笛卡尔坐标轴布局条目 */
export type CachedCartesianAxisEntry = Readonly<{
  axis: InputAxisLayout;
  layout: CoordinateAxisLayout | null;
  mappedTicks: ReadonlyArray<number>;
}>;

/** 二维笛卡尔坐标系第一段几何布局产物 */
export type Cartesian2DLayout = CoordinateLayout &
  Readonly<{
    cachedAxes?: Readonly<{
      entries: ReadonlyArray<CachedCartesianAxisEntry>;
      labelGap: number | undefined;
      xRange: NumericRange;
      yRange: NumericRange;
    }>;
  }>;

/** 一维笛卡尔坐标系第一段几何布局产物 */
export type Cartesian1DLayout = CoordinateLayout &
  Readonly<{
    origin: Position;
    angle: number;
    cachedAxes?: Readonly<{
      entries: ReadonlyArray<CachedCartesianAxisEntry>;
      labelGap: number | undefined;
      xRange: NumericRange;
    }>;
  }>;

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

    const tickLength = calculateAxisTickLength(axis.guide);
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

/** 根据逻辑跨度与可选角色覆盖推导二维笛卡尔坐标轴与网格的参考矩形 */
export const cartesianGuideFrameOf = (
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined,
  fallbackPlotArea: BoundsRect,
): BoundsRect => {
  const xRange = roleRanges?.x ?? logicalRanges.x ?? [fallbackPlotArea.x, fallbackPlotArea.x + fallbackPlotArea.width];
  const yRange = roleRanges?.y ?? logicalRanges.y ?? [fallbackPlotArea.y + fallbackPlotArea.height, fallbackPlotArea.y];
  const [x0, x1] = xRange;
  const [y0, y1] = yRange;
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
  };
};

const remapProvisionalScale = (
  scale: PositionScale,
  defaultInitialRange: NumericRange,
  targetRange: NumericRange,
): PositionScale => {
  const [p0, p1] = scale.range;
  const [d0, d1] = defaultInitialRange;
  const matchesInitial =
    (Math.abs(p0 - d0) <= 1e-6 && Math.abs(p1 - d1) <= 1e-6) ||
    (Math.abs(p0 - d1) <= 1e-6 && Math.abs(p1 - d0) <= 1e-6);
  if (!matchesInitial) return scale;

  const pSpan = p1 - p0;
  if (Math.abs(pSpan) <= 1e-12) return scale;

  const reversed = pSpan * (d1 - d0) < 0;
  const [t0, t1]: NumericRange = reversed ? [targetRange[1], targetRange[0]] : [targetRange[0], targetRange[1]];
  const ratio = (t1 - t0) / pSpan;
  const absRatio = Math.abs(ratio);
  return {
    ...scale,
    map: value => t0 + (scale.map(value) - p0) * ratio,
    bandwidth: scale.bandwidth * absRatio,
    step: scale.step * absRatio,
    range: [t0, t1],
  };
};

/** 计算非原点二维笛卡尔坐标轴可见刻度标签相对画布四边的视觉溢出；结构化忽略轴标题与原点轴 */
const calculateGuideOverflow = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>,
  { width, height }: Readonly<{ width: number; height: number }>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  axisLayouts.forEach((layout, index) => {
    if (layout === null) return;
    if (guides[index]?.placement?.kind === AxisPlacementKind.Origin) return;
    for (const label of layout.tickLabels) {
      bounds = mergeBounds(bounds, calculateAxisTextBounds(label));
    }
  });

  if (bounds === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };

  return {
    top: Math.max(0, -bounds.minY),
    right: Math.max(0, bounds.maxX - width),
    bottom: Math.max(0, bounds.maxY - height),
    left: Math.max(0, -bounds.minX),
  };
};

/**
 * 按一维居中内接轴的几何灵敏度，将各溢出文本项（含刻度标签与轴标题）直接换算为四边留白增量
 * @description 非限制边轴心仅随单边留白移动一半（灵敏度 `0.5`）；限制边按节点在 `plotArea` 中的相对位置夹紧到 `[0.5, 1]`
 */
const calculateCartesian1DAxisReserveDelta = (
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>,
  {
    plotArea,
    isXLimiting,
    isYLimiting,
    width,
    height,
  }: Readonly<{
    plotArea: BoundsRect;
    isXLimiting: boolean;
    isYLimiting: boolean;
    width: number;
    height: number;
  }>,
): BoundsInsets => {
  const delta: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  const sensitivityOf = (offsetFromOppositeEdge: number, span: number, limiting: boolean): number => {
    if (!limiting || span <= 1e-6) return 0.5;
    return Math.max(0.5, Math.min(1, offsetFromOppositeEdge / span));
  };

  const applyItem = (item: AxisTextLayout): void => {
    const bounds = calculateAxisTextBounds(item);
    const [nodeX, nodeY] = item.position;

    const topOverflow = -bounds.minY;
    if (topOverflow > 0) {
      const needed = topOverflow / sensitivityOf(plotArea.y + plotArea.height - nodeY, plotArea.height, isYLimiting);
      if (needed > delta.top) delta.top = needed;
    }

    const bottomOverflow = bounds.maxY - height;
    if (bottomOverflow > 0) {
      const needed = bottomOverflow / sensitivityOf(nodeY - plotArea.y, plotArea.height, isYLimiting);
      if (needed > delta.bottom) delta.bottom = needed;
    }

    const leftOverflow = -bounds.minX;
    if (leftOverflow > 0) {
      const needed = leftOverflow / sensitivityOf(plotArea.x + plotArea.width - nodeX, plotArea.width, isXLimiting);
      if (needed > delta.left) delta.left = needed;
    }

    const rightOverflow = bounds.maxX - width;
    if (rightOverflow > 0) {
      const needed = rightOverflow / sensitivityOf(nodeX - plotArea.x, plotArea.width, isXLimiting);
      if (needed > delta.right) delta.right = needed;
    }
  };

  for (const layout of axisLayouts) {
    if (layout === null) continue;
    for (const label of layout.tickLabels) applyItem(label);
    if (layout.title !== undefined) applyItem(layout.title);
  }

  return delta;
};

const cartesian1DDirectionOf = (direction: Cartesian1DDirection | undefined): number => {
  const effective = direction ?? DEFAULT_CARTESIAN_1D_DIRECTION;
  if (effective === Cartesian1DDirectionKeyword.Horizontal) return 0;
  if (effective === Cartesian1DDirectionKeyword.Vertical) return -90;
  return effective;
};

const initialTickLabelRotateOf = (guide: IRPlotAxisGuide, axisAngle: number): number => {
  if (guide.tickLabels === undefined || guide.tickLabels === false) return 0;
  if (guide.tickLabels.rotate !== undefined) return guide.tickLabels.rotate;
  switch (guide.tickLabels.orientation) {
    case AxisTickLabelOrientation.Horizontal:
      return 0;
    case AxisTickLabelOrientation.Vertical:
      return -90;
    case AxisTickLabelOrientation.Axis:
      return axisAngle;
    default:
      return 0;
  }
};

/** 二维笛卡尔坐标系第一段几何布局（含多轮刻度标签溢出收敛与轴布局缓存） */
export const layoutCartesian2DCoordinate = (ctx: CoordinateLayoutContext): Cartesian2DLayout => {
  if (ctx.plotAreaOverride !== undefined) {
    const plotArea = ctx.plotAreaOverride;
    return {
      plotArea,
      ranges: {
        x: [plotArea.x, plotArea.x + plotArea.width],
        y: [plotArea.y + plotArea.height, plotArea.y],
      },
    };
  }

  const xProvisional = ctx.scales.x;
  const yProvisional = ctx.scales.y;
  const baseReserve = ctx.reserve;
  let extraReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  for (let pass = 0; ; pass += 1) {
    const plotArea = layoutPlotArea({
      size: ctx.size,
      axes: ctx.axes.map(axis => ({ guide: axis.guide, ticks: axis.visibleTicks })),
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: addMarginReserve(baseReserve, extraReserve),
      margin: ctx.margin,
    }).plotArea;
    const xRange: NumericRange = [plotArea.x, plotArea.x + plotArea.width];
    const yRange: NumericRange = [plotArea.y + plotArea.height, plotArea.y];

    if (ctx.axes.length === 0 || xProvisional === undefined || yProvisional === undefined) {
      return { plotArea, ranges: { x: xRange, y: yRange } };
    }

    const projectX = remapProvisionalScale(xProvisional, [0, ctx.size.width], xRange);
    const projectY = remapProvisionalScale(yProvisional, [ctx.size.height, 0], yRange);
    const guideFrame = cartesianGuideFrameOf({ x: projectX.range, y: projectY.range }, undefined, plotArea);
    const entries: Array<CachedCartesianAxisEntry> = ctx.axes.map(axis => {
      const { guide, visibleTicks } = axis;
      if (guide.dimension !== 'x' && guide.dimension !== 'y') {
        return { axis, layout: null, mappedTicks: [] };
      }
      const isX = guide.dimension === 'x';
      const guideContext: CartesianGuideContext = {
        textMeasurer: ctx.textMeasurer,
        plotArea: guideFrame,
        projectX,
        projectY,
        xTicks: isX ? visibleTicks : EMPTY_TICKS,
        yTicks: isX ? EMPTY_TICKS : visibleTicks,
        fontSize: ctx.fontSize,
        labelGap: ctx.labelGap,
      };
      const activeScale = isX ? projectX : projectY;
      return {
        axis,
        layout: layoutCartesianAxis(guide, guideContext),
        mappedTicks: visibleTicks.values.map(value => activeScale.map(value)),
      };
    });

    const hasOriginAxis = ctx.axes.some(axis => axis.guide.placement?.kind === AxisPlacementKind.Origin);
    const cachedAxes = hasOriginAxis
      ? undefined
      : {
          entries,
          labelGap: ctx.labelGap,
          xRange: projectX.range,
          yRange: projectY.range,
        };

    if (pass + 1 >= MAX_GUIDE_LAYOUT_PASSES) {
      return { plotArea, ranges: { x: xRange, y: yRange }, ...(cachedAxes !== undefined ? { cachedAxes } : {}) };
    }

    const overflow = calculateGuideOverflow(
      ctx.axes.map(axis => axis.guide),
      entries.map(entry => entry.layout),
      ctx.size,
    );
    if (Object.values(overflow).every(value => value <= 1e-6)) {
      return { plotArea, ranges: { x: xRange, y: yRange }, ...(cachedAxes !== undefined ? { cachedAxes } : {}) };
    }

    extraReserve = addMarginReserve(extraReserve, overflow);
  }
};

/** 一维笛卡尔坐标系第一段几何布局（含居中内接斜轴端标签初始预留与灵敏度溢出收敛） */
export const layoutCartesian1DCoordinate = (
  direction: Cartesian1DDirection | undefined,
  ctx: CoordinateLayoutContext,
): Cartesian1DLayout => {
  const angle = cartesian1DDirectionOf(direction);
  const [directionX, directionY] = calculateUnitDirection(angle);
  const absX = Math.abs(directionX);
  const absY = Math.abs(directionY);

  if (ctx.plotAreaOverride !== undefined) {
    const plotArea = ctx.plotAreaOverride;
    const centerX = plotArea.x + plotArea.width / 2;
    const centerY = plotArea.y + plotArea.height / 2;
    const halfAlongX = absX > 1e-12 ? plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
    const halfAlongY = absY > 1e-12 ? plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
    const halfLength = Math.min(halfAlongX, halfAlongY);
    const origin: Position = [centerX - directionX * halfLength, centerY - directionY * halfLength];
    return {
      plotArea,
      origin,
      angle,
      ranges: { x: [0, 2 * halfLength] },
    };
  }

  const xProvisional = ctx.scales.x!;
  const defaultInitialRange: NumericRange = [0, Math.max(ctx.size.width, ctx.size.height)];
  const baseInsets = addMarginReserve(ctx.margin, ctx.reserve);

  // 初始端标签沿轴预留：按标签最终固定旋转角后的包围盒及比例尺实际首尾方向计算，在收敛前即响应宿主文本测量宽度且避免旋转标签误触发溢出
  const [provisionalStart, provisionalEnd] = xProvisional.range;
  const rangeSign = provisionalEnd >= provisionalStart ? 1 : -1;
  const effectiveDirectionX = directionX * rangeSign;
  const effectiveDirectionY = directionY * rangeSign;
  let initialLeft = 0;
  let initialRight = 0;
  let initialTop = 0;
  let initialBottom = 0;

  for (const { guide, candidateTicks } of ctx.axes) {
    if (guide.tickLabels === false) continue;
    const labels = candidateTicks.labels;
    if (labels.length === 0) continue;

    const style = guide.tickLabels || {};
    const labelRotate = initialTickLabelRotateOf(guide, angle);
    const first = calculateRotatedBoxSize(
      ctx.textMeasurer(buildGuideTextMeasurement(labels[0], style, ctx.fontSize)),
      labelRotate,
    );
    const last =
      labels.length === 1
        ? first
        : calculateRotatedBoxSize(
            ctx.textMeasurer(buildGuideTextMeasurement(labels[labels.length - 1], style, ctx.fontSize)),
            labelRotate,
          );
    if (absX > 1e-6) {
      const leftHalf = (effectiveDirectionX >= 0 ? first.width : last.width) / 2;
      const rightHalf = (effectiveDirectionX >= 0 ? last.width : first.width) / 2;
      if (leftHalf > initialLeft) initialLeft = leftHalf;
      if (rightHalf > initialRight) initialRight = rightHalf;
    }
    if (absY > 1e-6) {
      const topHalf = (effectiveDirectionY >= 0 ? first.height : last.height) / 2;
      const bottomHalf = (effectiveDirectionY >= 0 ? last.height : first.height) / 2;
      if (topHalf > initialTop) initialTop = topHalf;
      if (bottomHalf > initialBottom) initialBottom = bottomHalf;
    }
  }

  const initialReserve: BoundsInsets = {
    top: initialTop,
    right: initialRight,
    bottom: initialBottom,
    left: initialLeft,
  };
  let extraReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  for (let pass = 0; ; pass += 1) {
    const plotArea = rectFromInsets(
      ctx.size.width,
      ctx.size.height,
      addMarginReserve(addMarginReserve(baseInsets, extraReserve), initialReserve),
    );
    const centerX = plotArea.x + plotArea.width / 2;
    const centerY = plotArea.y + plotArea.height / 2;
    const halfAlongX = absX > 1e-12 ? plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
    const halfAlongY = absY > 1e-12 ? plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
    const halfLength = Math.min(halfAlongX, halfAlongY);
    const origin: Position = [centerX - directionX * halfLength, centerY - directionY * halfLength];
    const xRange: NumericRange = [0, 2 * halfLength];

    if (ctx.axes.length === 0) {
      return { plotArea, origin, angle, ranges: { x: xRange } };
    }

    const guideScale = remapProvisionalScale(xProvisional, defaultInitialRange, xRange);
    const guideFrame = createCartesian1DCoordinate(guideScale, angle, origin);
    const entries: Array<CachedCartesianAxisEntry> = ctx.axes.map(axis => {
      const { guide, visibleTicks } = axis;
      if (guide.dimension !== 'x') return { axis, layout: null, mappedTicks: [] };
      const guideContext: Cartesian1DGuideContext = {
        textMeasurer: ctx.textMeasurer,
        xTicks: visibleTicks,
        fontSize: ctx.fontSize,
        labelGap: ctx.labelGap,
      };
      return {
        axis,
        layout: layoutCartesian1DAxis(guide, guideContext, guideFrame),
        mappedTicks: visibleTicks.values.map(value => guideScale.map(value)),
      };
    });
    const cachedAxes = {
      entries,
      labelGap: ctx.labelGap,
      xRange: guideScale.range,
    };

    if (pass + 1 >= MAX_1D_GUIDE_LAYOUT_PASSES) {
      return { plotArea, origin, angle, ranges: { x: xRange }, cachedAxes };
    }

    const isXLimiting = halfAlongX <= halfAlongY + 1e-9;
    const isYLimiting = halfAlongY <= halfAlongX + 1e-9;
    const delta = calculateCartesian1DAxisReserveDelta(
      entries.map(entry => entry.layout),
      {
        plotArea,
        width: ctx.size.width,
        height: ctx.size.height,
        isXLimiting,
        isYLimiting,
      },
    );
    if (Object.values(delta).every(value => value <= 1e-6)) {
      return { plotArea, origin, angle, ranges: { x: xRange }, cachedAxes };
    }

    extraReserve = addMarginReserve(extraReserve, delta);
  }
};
