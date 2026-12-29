import type { PathCommand } from '@retikz/core';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateGridProjectionContext,
  CoordinateLayout,
  InputAxisLayout,
  PositionScale,
  TickSet,
} from '../../../../contract';
import { defineCoordinate } from '../../../../contract';
import { addMarginReserve } from '../../../../geometry';
import type { Cartesian1DDirection, IRPlotAxisGuide } from '../../../../schemas';
import {
  AxisPlacementKind,
  AxisTickLabelOrientation,
  BuiltinPlotCoordinate,
  Cartesian1DDirectionKeyword,
  Cartesian1DSchema,
  Cartesian2DSchema,
} from '../../../../schemas';
import type { DimensionRole } from '../../../../shared';
import { buildGuideTextMeasurement, calculateRotatedBoxSize, calculateUnitDirection } from '../../../../shared';
import { layoutCartesian1DAxis, layoutCartesianAxis } from './axis';
import { createCartesian1DCoordinate, createCartesianCoordinate } from './frame';
import { calculateCartesian1DAxisReserveDelta, calculateGuideOverflow } from './guide-bounds';
import { layoutPlotArea, rectFromInsets } from './layout';
import type { Cartesian1DGuideContext, CartesianGuideContext } from './types';

const EMPTY_TICKS: TickSet = { values: [], labels: [] };

/** tick label 视觉外延反馈到 plotArea 的最大收敛轮数 */
const MAX_GUIDE_LAYOUT_PASSES = 3;

/** 一维居中内接坐标轴文本外延反馈的最大收敛轮数 */
const MAX_1D_GUIDE_LAYOUT_PASSES = 6;

const DEFAULT_CARTESIAN_1D_DIRECTION = Cartesian1DSchema.shape.direction.parse(undefined);

type CachedCartesianAxisEntry = Readonly<{
  axis: InputAxisLayout;
  layout: CoordinateAxisLayout | null;
  mappedTicks: ReadonlyArray<number>;
}>;

type Cartesian2DLayout = CoordinateLayout &
  Readonly<{
    cachedAxes?: Readonly<{
      entries: ReadonlyArray<CachedCartesianAxisEntry>;
      labelGap: number | undefined;
      xRange: NumericRange;
      yRange: NumericRange;
    }>;
  }>;

type Cartesian1DLayout = CoordinateLayout &
  Readonly<{
    origin: Position;
    angle: number;
    cachedAxes?: Readonly<{
      entries: ReadonlyArray<CachedCartesianAxisEntry>;
      labelGap: number | undefined;
      xRange: NumericRange;
    }>;
  }>;

const rangesClose = (left: NumericRange, right: NumericRange): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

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

const matchesCachedCartesianAxes = (
  entries: ReadonlyArray<CachedCartesianAxisEntry>,
  axes: ReadonlyArray<InputAxisLayout>,
  scaleFor: (dimension: string) => PositionScale | undefined,
): boolean => {
  if (entries.length !== axes.length) return false;
  for (let index = 0; index < entries.length; index += 1) {
    const cached = entries[index];
    const current = axes[index];
    if (cached.axis.guide !== current.guide) return false;
    const cachedTicks = cached.axis.visibleTicks;
    const currentTicks = current.visibleTicks;
    if (
      cachedTicks.values.length !== currentTicks.values.length ||
      cachedTicks.labels.length !== currentTicks.labels.length
    ) {
      return false;
    }
    const scale = scaleFor(current.guide.dimension);
    for (let tickIndex = 0; tickIndex < currentTicks.values.length; tickIndex += 1) {
      if (
        cachedTicks.values[tickIndex] !== currentTicks.values[tickIndex] ||
        cachedTicks.labels[tickIndex] !== currentTicks.labels[tickIndex]
      ) {
        return false;
      }
      if (scale !== undefined) {
        const mapped = scale.map(currentTicks.values[tickIndex]);
        const cachedMapped = cached.mappedTicks[tickIndex];
        const bothNaN = Number.isNaN(mapped) && Number.isNaN(cachedMapped);
        if (!bothNaN && Math.abs(mapped - cachedMapped) > 1e-6) return false;
      }
    }
  }
  return true;
};

/** 将一维笛卡尔方向关键字或数值度数解析为屏幕顺时针角度（度） */
const cartesian1DDirectionOf = (direction: Cartesian1DDirection | undefined): number => {
  const effective = direction ?? DEFAULT_CARTESIAN_1D_DIRECTION;
  if (effective === Cartesian1DDirectionKeyword.Horizontal) return 0;
  if (effective === Cartesian1DDirectionKeyword.Vertical) return -90;

  return effective;
};

/** 计算一维轴刻度标签初始预留使用的固定旋转角度（度） */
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

const cartesianGuideFrameOf = (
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

const cartesian2DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Cartesian2D,
  domainPadding: { roles: ['x', 'y'], screenAxes: { x: 'x', y: 'y' } },
  schema: Cartesian2DSchema,
  roles: ['x', 'y'],
  layout: (_coordinate, ctx): Cartesian2DLayout => {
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
  },
  createFrame: (_coordinate, _layout, ctx) => createCartesianCoordinate(ctx.scales.x!, ctx.scales.y!),
  guides: {
    layoutAxes: (
      _coordinate,
      frame,
      layout,
      { axes, logicalRanges, fontSize, labelGap, textMeasurer, roleRanges }: CoordinateAxisLayoutContext,
    ): Array<CoordinateAxisLayout | null> => {
      const guideFrame = cartesianGuideFrameOf(logicalRanges, roleRanges, layout.plotArea);
      const xScale = frame.roles.x.scale!;
      const yScale = frame.roles.y!.scale!;
      const cached = layout.cachedAxes;
      if (
        cached !== undefined &&
        roleRanges === undefined &&
        labelGap === cached.labelGap &&
        rangesClose(xScale.range, cached.xRange) &&
        rangesClose(yScale.range, cached.yRange) &&
        matchesCachedCartesianAxes(cached.entries, axes, dim =>
          dim === 'x' ? xScale : dim === 'y' ? yScale : undefined,
        )
      ) {
        return cached.entries.map(entry => entry.layout);
      }
      return axes.map(({ guide, visibleTicks }) => {
        if (guide.dimension !== 'x' && guide.dimension !== 'y') return null;
        const isX = guide.dimension === 'x';
        const guideContext: CartesianGuideContext = {
          textMeasurer,
          plotArea: guideFrame,
          projectX: xScale,
          projectY: yScale,
          xTicks: isX ? visibleTicks : EMPTY_TICKS,
          yTicks: isX ? EMPTY_TICKS : visibleTicks,
          fontSize,
          labelGap,
        };
        return layoutCartesianAxis(guide, guideContext);
      });
    },
    projectGridLine: (
      _coordinate,
      _frame,
      layout,
      { role, mappedValue, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (!Number.isFinite(mappedValue)) return null;
      const guideFrame = cartesianGuideFrameOf(logicalRanges, roleRanges, layout.plotArea);
      if (role === 'x') {
        return [
          { kind: 'move', to: [mappedValue, guideFrame.y] },
          { kind: 'line', to: [mappedValue, guideFrame.y + guideFrame.height] },
        ];
      }
      if (role === 'y') {
        return [
          { kind: 'move', to: [guideFrame.x, mappedValue] },
          { kind: 'line', to: [guideFrame.x + guideFrame.width, mappedValue] },
        ];
      }
      return null;
    },
  },
});

const cartesian1DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Cartesian1D,
  schema: Cartesian1DSchema,
  roles: ['x'],
  domainPadding: { roles: ['x'], screenAxes: { x: 'x' } },
  layout: (coordinate, ctx): Cartesian1DLayout => {
    const angle = cartesian1DDirectionOf(coordinate.direction);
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
  },
  createFrame: (_coordinate, layout, ctx) => createCartesian1DCoordinate(ctx.scales.x!, layout.angle, layout.origin),
  guides: {
    layoutAxes: (
      _coordinate,
      frame,
      layout,
      { axes, logicalRanges, fontSize, labelGap, textMeasurer, roleRanges }: CoordinateAxisLayoutContext,
    ): Array<CoordinateAxisLayout | null> => {
      const scale = frame.roles.x.scale!;
      const activeRange = scale.range;
      const guideRange = roleRanges?.x ?? logicalRanges.x ?? activeRange;
      const cached = layout.cachedAxes;
      if (
        cached !== undefined &&
        roleRanges === undefined &&
        labelGap === cached.labelGap &&
        rangesClose(activeRange, cached.xRange) &&
        rangesClose(guideRange, cached.xRange) &&
        matchesCachedCartesianAxes(cached.entries, axes, dim => (dim === 'x' ? scale : undefined))
      ) {
        return cached.entries.map(entry => entry.layout);
      }
      const guideScale: PositionScale =
        guideRange[0] === activeRange[0] && guideRange[1] === activeRange[1]
          ? scale
          : { ...scale, range: [guideRange[0], guideRange[1]] };
      const guideFrame = createCartesian1DCoordinate(guideScale, layout.angle, layout.origin);
      return axes.map(({ guide, visibleTicks }) => {
        if (guide.dimension !== 'x') return null;
        const guideContext: Cartesian1DGuideContext = {
          textMeasurer,
          xTicks: visibleTicks,
          fontSize,
          labelGap,
        };
        return layoutCartesian1DAxis(guide, guideContext, guideFrame);
      });
    },
    projectGridLine: null,
  },
});

/** 笛卡尔内置坐标系 definitions */
export const CARTESIAN_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  cartesian2DCoordinateDefinition,
  cartesian1DCoordinateDefinition,
];
