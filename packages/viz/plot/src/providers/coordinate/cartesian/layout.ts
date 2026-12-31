import type { TextBlockMetrics } from '@retikz/core';
import type { AxisAlignedBounds, BoundsInsets, BoundsRect, NumericRange, Position } from '@retikz/math';
import { mergeBounds } from '@retikz/math';

import type {
  AxisTextLayout,
  CoordinateAxisLayout,
  CoordinateLayout,
  CoordinateLayoutContext,
  PositionScale,
} from '../../../contract';
import { RetikzPlotError } from '../../../error';
import {
  addMarginReserve,
  assertNonNegativeMargins,
  calculateAxisTextBounds,
  calculateRotatedBoxBounds,
  calculateUnitDirection,
} from '../../../geometry';
import type { Cartesian1DDirection, IRPlotAxisGuide } from '../../../schemas';
import { Cartesian1DDirectionKeyword, Cartesian1DSchema } from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import {
  assembleAxisLayout,
  axisShapeTickMarkOf,
  detectAxisCrossings,
  sampleAxisVisibleTicks,
  shapeTickMarkBoxOf,
} from '../../guide';
import { buildCartesian1DAxisGeometry, buildCartesianAxisGeometry } from './axis';

/** 笛卡尔（2D / 1D）轴溢出反馈到 plotArea 的最大收敛轮数 */
const MAX_GUIDE_LAYOUT_PASSES = 3;

const DEFAULT_CARTESIAN_1D_DIRECTION = Cartesian1DSchema.shape.direction.parse(undefined);

/** 一维笛卡尔坐标系第一段几何布局产物 */
export type Cartesian1DLayout = CoordinateLayout &
  Readonly<{
    origin: Position;
    angle: number;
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

/** 根据逻辑跨度与可选角色覆盖推导二维笛卡尔坐标轴与网格的参考矩形 */
export const cartesianGuideFrameOf = (
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>> | undefined,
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
  targetRange: NumericRange,
  isFixedRange: boolean,
): PositionScale => {
  if (isFixedRange) return scale;

  const [p0, p1] = scale.range;
  const pSpan = p1 - p0;
  if (Math.abs(pSpan) <= 1e-12) return scale;

  const reversed = pSpan * (targetRange[1] - targetRange[0]) < 0;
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

const pointBounds = ([x, y]: Position): AxisAlignedBounds => ({ minX: x, maxX: x, minY: y, maxY: y });

const collectAxisMarkBounds = (
  guide: IRPlotAxisGuide,
  layout: CoordinateAxisLayout,
  current: AxisAlignedBounds | undefined,
): AxisAlignedBounds | undefined => {
  let bounds = current;
  if (layout.tickLines !== undefined) {
    for (const [from, to] of layout.tickLines) {
      bounds = mergeBounds(bounds, pointBounds(from));
      bounds = mergeBounds(bounds, pointBounds(to));
    }
  }
  if (layout.tickShapes !== undefined && layout.tickShapes.length > 0) {
    const mark = axisShapeTickMarkOf(guide);
    if (mark !== null) {
      for (const placement of layout.tickShapes) {
        bounds = mergeBounds(bounds, calculateRotatedBoxBounds(shapeTickMarkBoxOf(mark, placement)));
      }
    }
  }
  return bounds;
};

/** 计算全部二维笛卡尔坐标轴（含原点轴）可见刻度标记与刻度标签相对画布四边的视觉溢出；结构化忽略轴标题避免长标题压扁 2D 绘图区 */
const calculateGuideOverflow = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  axisLayouts: ReadonlyArray<CoordinateAxisLayout | null>,
  { width, height }: Readonly<{ width: number; height: number }>,
): BoundsInsets => {
  let bounds: AxisAlignedBounds | undefined;
  for (let index = 0; index < axisLayouts.length; index += 1) {
    const layout = axisLayouts[index];
    if (layout === null) continue;
    bounds = collectAxisMarkBounds(guides[index], layout, bounds);
    for (const label of layout.tickLabels) {
      bounds = mergeBounds(bounds, calculateAxisTextBounds(label));
    }
  }

  if (bounds === undefined) return { top: 0, right: 0, bottom: 0, left: 0 };

  return {
    top: Math.max(0, -bounds.minY),
    right: Math.max(0, bounds.maxX - width),
    bottom: Math.max(0, bounds.maxY - height),
    left: Math.max(0, -bounds.minX),
  };
};

/**
 * 按一维居中内接轴的几何灵敏度，将各溢出项（含刻度标记、刻度标签与轴标题）直接换算为四边留白增量
 * @description 非限制边轴心仅随单边留白移动一半（灵敏度 `0.5`）；限制边按节点在 `plotArea` 中的相对位置夹紧到 `[0.5, 1]`
 */
const calculateCartesian1DAxisReserveDelta = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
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

  const applyBounds = (bounds: AxisAlignedBounds, [nodeX, nodeY]: Position): void => {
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

  const applyItem = (item: AxisTextLayout): void => {
    applyBounds(calculateAxisTextBounds(item), item.position);
  };

  for (let index = 0; index < axisLayouts.length; index += 1) {
    const layout = axisLayouts[index];
    if (layout === null) continue;
    if (layout.tickLines !== undefined) {
      for (const [from, to] of layout.tickLines) {
        applyBounds(pointBounds(to), from);
      }
    }
    if (layout.tickShapes !== undefined && layout.tickShapes.length > 0) {
      const mark = axisShapeTickMarkOf(guides[index]);
      if (mark !== null) {
        for (const placement of layout.tickShapes) {
          applyBounds(calculateRotatedBoxBounds(shapeTickMarkBoxOf(mark, placement)), placement.point);
        }
      }
    }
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

const cartesian2DMarginsOf = (
  reserve: BoundsInsets,
  extraReserve: BoundsInsets,
  margin: Partial<BoundsInsets> | undefined,
): BoundsInsets => ({
  top: margin?.top ?? reserve.top + extraReserve.top,
  right: margin?.right ?? reserve.right + extraReserve.right,
  bottom: margin?.bottom ?? reserve.bottom + extraReserve.bottom,
  left: margin?.left ?? reserve.left + extraReserve.left,
});

/** 二维笛卡尔坐标系第一段几何布局（从硬基础约束起步，按实际避让后 4 角点 OBB 单调累进收敛） */
export const layoutCartesian2DCoordinate = (ctx: CoordinateLayoutContext): CoordinateLayout => {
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
  const xFixed = ctx.fixedRangeRoles?.includes('x') ?? false;
  const yFixed = ctx.fixedRangeRoles?.includes('y') ?? false;
  const xSpanLocked = xFixed || ctx.roleRanges?.x !== undefined;
  const ySpanLocked = yFixed || ctx.roleRanges?.y !== undefined;
  const guides = ctx.axes.map(axis => axis.guide);
  let extraReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  let plotArea = rectFromInsets(
    ctx.size.width,
    ctx.size.height,
    cartesian2DMarginsOf(ctx.reserve, extraReserve, ctx.margin),
  );

  const allSidesLocked =
    (ctx.margin?.top !== undefined || ySpanLocked) &&
    (ctx.margin?.bottom !== undefined || ySpanLocked) &&
    (ctx.margin?.left !== undefined || xSpanLocked) &&
    (ctx.margin?.right !== undefined || xSpanLocked);

  if (!allSidesLocked && ctx.axes.length > 0 && xProvisional !== undefined && yProvisional !== undefined) {
    const baselineCaches = ctx.axes.map(() => new Map<string, TextBlockMetrics>());
    for (let pass = 0; pass < MAX_GUIDE_LAYOUT_PASSES; pass += 1) {
      const xRange: NumericRange = [plotArea.x, plotArea.x + plotArea.width];
      const yRange: NumericRange = [plotArea.y + plotArea.height, plotArea.y];
      const projectX = remapProvisionalScale(xProvisional, xRange, xFixed);
      const projectY = remapProvisionalScale(yProvisional, yRange, yFixed);
      const guideFrame = cartesianGuideFrameOf({ x: projectX.range, y: projectY.range }, ctx.roleRanges, plotArea);
      const projected = ctx.axes.map(({ guide, candidateTicks }) => {
        if (guide.dimension !== 'x' && guide.dimension !== 'y') return null;
        const axisScale = guide.dimension === 'x' ? projectX : projectY;
        const visibleTicks = sampleAxisVisibleTicks(candidateTicks, guide.ticks, value => axisScale.map(value));
        const geometry = buildCartesianAxisGeometry(guide, guideFrame, projectX, projectY);
        return { guide, ticks: visibleTicks, scale: axisScale, geometry };
      });
      const crossingsByAxis = detectAxisCrossings(projected);
      const layouts = projected.map((entry, axisIndex) => {
        if (entry === null) return null;
        const crossings = crossingsByAxis[axisIndex];
        return assembleAxisLayout(entry.guide, entry.ticks, entry.scale, entry.geometry, {
          ...ctx,
          includeTitle: false,
          baselineMeasureCache: baselineCaches[axisIndex],
          ...(crossings.length > 0 ? { crossings } : {}),
        });
      });

      const rawOverflow = calculateGuideOverflow(guides, layouts, ctx.size);
      const unlockedOverflow: BoundsInsets = {
        top: ctx.margin?.top !== undefined || ySpanLocked ? 0 : rawOverflow.top,
        right: ctx.margin?.right !== undefined || xSpanLocked ? 0 : rawOverflow.right,
        bottom: ctx.margin?.bottom !== undefined || ySpanLocked ? 0 : rawOverflow.bottom,
        left: ctx.margin?.left !== undefined || xSpanLocked ? 0 : rawOverflow.left,
      };
      if (
        unlockedOverflow.top <= 1e-6 &&
        unlockedOverflow.right <= 1e-6 &&
        unlockedOverflow.bottom <= 1e-6 &&
        unlockedOverflow.left <= 1e-6
      ) {
        break;
      }

      extraReserve = addMarginReserve(extraReserve, unlockedOverflow);
      plotArea = rectFromInsets(
        ctx.size.width,
        ctx.size.height,
        cartesian2DMarginsOf(ctx.reserve, extraReserve, ctx.margin),
      );
    }
  }

  return {
    plotArea,
    ranges: {
      x: [plotArea.x, plotArea.x + plotArea.width],
      y: [plotArea.y + plotArea.height, plotArea.y],
    },
  };
};

const cartesian1DSpanOf = (
  plotArea: BoundsRect,
  directionX: number,
  directionY: number,
): Readonly<{ origin: Position; halfLength: number; isXLimiting: boolean; isYLimiting: boolean }> => {
  const absX = Math.abs(directionX);
  const absY = Math.abs(directionY);
  const centerX = plotArea.x + plotArea.width / 2;
  const centerY = plotArea.y + plotArea.height / 2;
  const halfAlongX = absX > 1e-12 ? plotArea.width / (2 * absX) : Number.POSITIVE_INFINITY;
  const halfAlongY = absY > 1e-12 ? plotArea.height / (2 * absY) : Number.POSITIVE_INFINITY;
  const halfLength = Math.min(halfAlongX, halfAlongY);
  return {
    origin: [centerX - directionX * halfLength, centerY - directionY * halfLength],
    halfLength,
    isXLimiting: halfAlongX <= halfAlongY + 1e-9,
    isYLimiting: halfAlongY <= halfAlongX + 1e-9,
  };
};

/** 一维笛卡尔坐标系第一段几何布局（从硬基础约束起步，按实际避让后 4 角点 OBB 灵敏度单调累进收敛） */
export const layoutCartesian1DCoordinate = (
  direction: Cartesian1DDirection | undefined,
  ctx: CoordinateLayoutContext,
): Cartesian1DLayout => {
  const angle = cartesian1DDirectionOf(direction);
  const [directionX, directionY] = calculateUnitDirection(angle);

  if (ctx.plotAreaOverride !== undefined) {
    const plotArea = ctx.plotAreaOverride;
    const { origin, halfLength } = cartesian1DSpanOf(plotArea, directionX, directionY);
    return {
      plotArea,
      origin,
      angle,
      ranges: { x: [0, 2 * halfLength] },
    };
  }

  const xProvisional = ctx.scales.x;
  const xFixed = ctx.fixedRangeRoles?.includes('x') ?? false;
  const xSpanLocked = xFixed || ctx.roleRanges?.x !== undefined;
  const baseInsets = addMarginReserve(ctx.margin, ctx.reserve);
  const guides = ctx.axes.map(axis => axis.guide);
  let extraReserve: BoundsInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  let plotArea = rectFromInsets(ctx.size.width, ctx.size.height, baseInsets);

  if (ctx.axes.length > 0 && xProvisional !== undefined) {
    const baselineCaches = ctx.axes.map(() => new Map<string, TextBlockMetrics>());
    for (let pass = 0; pass < MAX_GUIDE_LAYOUT_PASSES; pass += 1) {
      const { origin, halfLength, isXLimiting, isYLimiting } = cartesian1DSpanOf(plotArea, directionX, directionY);
      const xRange: NumericRange = [0, 2 * halfLength];
      const guideScale = remapProvisionalScale(xProvisional, xRange, xFixed);
      const axisSpan = ctx.roleRanges?.x ?? guideScale.range;
      const layouts = ctx.axes.map(({ guide, candidateTicks }, axisIndex) => {
        if (guide.dimension !== 'x') return null;
        const visibleTicks = sampleAxisVisibleTicks(candidateTicks, guide.ticks, value => guideScale.map(value));
        const geometry = buildCartesian1DAxisGeometry(guide, origin, angle, axisSpan);
        return assembleAxisLayout(guide, visibleTicks, guideScale, geometry, {
          ...ctx,
          baselineMeasureCache: baselineCaches[axisIndex],
        });
      });

      const rawDelta = calculateCartesian1DAxisReserveDelta(guides, layouts, {
        plotArea,
        width: ctx.size.width,
        height: ctx.size.height,
        isXLimiting,
        isYLimiting,
      });
      const delta: BoundsInsets = {
        top: xSpanLocked && isYLimiting && directionY < -1e-12 ? 0 : rawDelta.top,
        right: xSpanLocked && isXLimiting && directionX > 1e-12 ? 0 : rawDelta.right,
        bottom: xSpanLocked && isYLimiting && directionY > 1e-12 ? 0 : rawDelta.bottom,
        left: xSpanLocked && isXLimiting && directionX < -1e-12 ? 0 : rawDelta.left,
      };
      if (delta.top <= 1e-6 && delta.right <= 1e-6 && delta.bottom <= 1e-6 && delta.left <= 1e-6) {
        break;
      }

      extraReserve = addMarginReserve(extraReserve, delta);
      plotArea = rectFromInsets(ctx.size.width, ctx.size.height, addMarginReserve(baseInsets, extraReserve));
    }
  }

  const { origin, halfLength } = cartesian1DSpanOf(plotArea, directionX, directionY);
  return {
    plotArea,
    origin,
    angle,
    ranges: { x: [0, 2 * halfLength] },
  };
};
