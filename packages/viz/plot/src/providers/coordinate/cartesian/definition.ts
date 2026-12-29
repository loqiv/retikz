import type { PathCommand } from '@retikz/core';
import type { NumericRange } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateGridProjectionContext,
  InputAxisLayout,
  PositionScale,
  TickSet,
} from '../../../contract';
import { defineCoordinate } from '../../../contract';
import { BuiltinPlotCoordinate, Cartesian1DSchema, Cartesian2DSchema } from '../../../schemas';
import { layoutCartesian1DAxis, layoutCartesianAxis } from './axis';
import { createCartesian1DCoordinate, createCartesianCoordinate } from './frame';
import type { CachedCartesianAxisEntry } from './layout';
import { cartesianGuideFrameOf, layoutCartesian1DCoordinate, layoutCartesian2DCoordinate } from './layout';
import type { Cartesian1DGuideContext, CartesianGuideContext } from './types';

const EMPTY_TICKS: TickSet = { values: [], labels: [] };

const rangesClose = (left: NumericRange, right: NumericRange): boolean =>
  Math.abs(left[0] - right[0]) <= 1e-6 && Math.abs(left[1] - right[1]) <= 1e-6;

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

const cartesian2DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Cartesian2D,
  domainPadding: { roles: ['x', 'y'], screenAxes: { x: 'x', y: 'y' } },
  schema: Cartesian2DSchema,
  roles: ['x', 'y'],
  layout: (_coordinate, ctx) => layoutCartesian2DCoordinate(ctx),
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
  layout: (coordinate, ctx) => layoutCartesian1DCoordinate(coordinate.direction, ctx),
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
