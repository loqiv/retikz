import type { PathCommand } from '@retikz/core';
import type { BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateGridProjectionContext,
  CoordinateLayout,
  PositionScale,
} from '../../../../contract';
import { defineCoordinate } from '../../../../contract';
import type { Cartesian1DGuideContext, CartesianGuideContext } from '../../../../geometry';
import {
  addMarginReserve,
  calculateCartesian1DAxisReserveDelta,
  calculateGuideOverflow,
  createCartesian1DCoordinate,
  createCartesianCoordinate,
  createEmptyTicks,
} from '../../../../geometry';
import type { Cartesian1DDirection, IRPlotAxisGuide } from '../../../../schemas';
import {
  AxisTickLabelOrientation,
  BuiltinPlotCoordinate,
  Cartesian1DDirectionKeyword,
  Cartesian1DSchema,
  Cartesian2DSchema,
} from '../../../../schemas';
import type { DimensionRole } from '../../../../shared';
import { buildGuideTextMeasurement, calculateRotatedBoxSize, calculateUnitDirection } from '../../../../shared';
import { layoutCartesian1DAxis, layoutCartesianAxis } from './axis';
import { layoutPlotArea, rectFromInsets } from './layout';

const EMPTY_TICKS = createEmptyTicks();

/** tick label 视觉外延反馈到 plotArea 的最大收敛轮数 */
const MAX_GUIDE_LAYOUT_PASSES = 3;

/** 一维居中内接坐标轴文本外延反馈的最大收敛轮数 */
const MAX_1D_GUIDE_LAYOUT_PASSES = 6;

const DEFAULT_CARTESIAN_1D_DIRECTION = Cartesian1DSchema.shape.direction.parse(undefined);

type Cartesian1DLayout = CoordinateLayout &
  Readonly<{
    origin: Position;
    angle: number;
  }>;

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
  domainPadding: { roles: ['x', 'y'] },
  schema: Cartesian2DSchema,
  roles: ['x', 'y'],
  rolePolicies: {
    x: { screenAxis: 'x', rangeDirection: 'increasing' },
    y: { screenAxis: 'y', rangeDirection: 'decreasing', includePathBaseline: true },
  },
  maxAxisReservePasses: MAX_GUIDE_LAYOUT_PASSES,
  refineAxisReserve: (_coordinate, context) => {
    const overflow = calculateGuideOverflow(context.guides, context.axisLayouts, context);
    return Object.values(overflow).every(value => value <= 1e-6) ? null : overflow;
  },
  layout: (_coordinate, ctx) => {
    const plotArea =
      ctx.plotAreaOverride ??
      layoutPlotArea({
        size: ctx.size,
        axes: ctx.axes.map(axis => ({ guide: axis.guide, ticks: axis.visibleTicks })),
        text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
        reserve: ctx.reserve,
        margin: ctx.margin,
      }).plotArea;
    return {
      plotArea,
      ranges: {
        x: [plotArea.x, plotArea.x + plotArea.width],
        y: [plotArea.y + plotArea.height, plotArea.y],
      },
    };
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
      const xScale = frame.roleScales!.x!;
      const yScale = frame.roleScales!.y!;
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
      { role, coordinate: projected, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (!Number.isFinite(projected)) return null;
      const guideFrame = cartesianGuideFrameOf(logicalRanges, roleRanges, layout.plotArea);
      if (role === 'x') {
        return [
          { kind: 'move', to: [projected, guideFrame.y] },
          { kind: 'line', to: [projected, guideFrame.y + guideFrame.height] },
        ];
      }
      if (role === 'y') {
        return [
          { kind: 'move', to: [guideFrame.x, projected] },
          { kind: 'line', to: [guideFrame.x + guideFrame.width, projected] },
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
  rolePolicies: {
    x: { screenAxis: 'x', rangeDirection: 'increasing' },
  },
  domainPadding: { roles: ['x'] },
  maxAxisReservePasses: MAX_1D_GUIDE_LAYOUT_PASSES,
  refineAxisReserve: (coordinate, context) => {
    const angle = cartesian1DDirectionOf(coordinate.direction);
    const [directionX, directionY] = calculateUnitDirection(angle);
    const absX = Math.abs(directionX);
    const absY = Math.abs(directionY);
    const halfAlongX = absX > 1e-12 ? context.plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
    const halfAlongY = absY > 1e-12 ? context.plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
    const isXLimiting = halfAlongX <= halfAlongY + 1e-9;
    const isYLimiting = halfAlongY <= halfAlongX + 1e-9;
    const delta = calculateCartesian1DAxisReserveDelta(context.axisLayouts, {
      ...context,
      isXLimiting,
      isYLimiting,
    });
    return Object.values(delta).every(value => value <= 1e-6) ? null : delta;
  },
  layout: (coordinate, ctx): Cartesian1DLayout => {
    const angle = cartesian1DDirectionOf(coordinate.direction);
    const [directionX, directionY] = calculateUnitDirection(angle);
    const absX = Math.abs(directionX);
    const absY = Math.abs(directionY);
    const baseInsets = addMarginReserve(ctx.margin, ctx.reserve);

    // 初始端标签沿轴预留：按标签最终固定旋转角后的包围盒及比例尺实际首尾方向计算，在收敛前即响应宿主文本测量宽度且避免旋转标签误触发溢出
    let initialReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
    if (ctx.plotAreaOverride === undefined) {
      const [provisionalStart, provisionalEnd] = ctx.roles.x!.scale.range();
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

      initialReserve = { top: initialTop, right: initialRight, bottom: initialBottom, left: initialLeft };
    }

    const plotArea =
      ctx.plotAreaOverride ??
      rectFromInsets(ctx.size.width, ctx.size.height, addMarginReserve(baseInsets, initialReserve));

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
  },
  createFrame: (_coordinate, layout, ctx) => createCartesian1DCoordinate(ctx.scales.x!, layout.angle, layout.origin),
  guides: {
    layoutAxes: (
      _coordinate,
      frame,
      layout,
      { axes, logicalRanges, fontSize, labelGap, textMeasurer, roleRanges }: CoordinateAxisLayoutContext,
    ): Array<CoordinateAxisLayout | null> => {
      const scale = frame.roleScales!.x!;
      const activeRange = scale.range();
      const guideRange = roleRanges?.x ?? logicalRanges.x ?? activeRange;
      const guideScale: PositionScale =
        guideRange[0] === activeRange[0] && guideRange[1] === activeRange[1]
          ? scale
          : { ...scale, range: () => [guideRange[0], guideRange[1]] };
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
