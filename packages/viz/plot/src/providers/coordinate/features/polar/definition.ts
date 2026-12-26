import type { PathCommand } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  ChannelDefinition,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateGridProjectionContext,
  CoordinateLayout,
  PositionScale,
  TickSet,
} from '../../../../contract';
import { defineChannel, defineCoordinate, PositionScaleContinuity } from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { Polar1DCoordinateFrame, PolarCoordinateFrame, PolarGuideContext } from '../../../../geometry';
import {
  buildPolarFixedRadiusCurve,
  createEmptyTicks,
  createPolar1DCoordinate,
  createPolarCoordinate,
  isPolarDirectionEqual,
} from '../../../../geometry';
import type { IRPlotAxisGuide } from '../../../../schemas';
import {
  AxisPlacementKind,
  BuiltinPlotCoordinate,
  PlotMark,
  Polar1DSchema,
  Polar2DCellProjectionSchema,
  Polar2DSchema,
  Polar2DSegmentProjectionSchema,
  PolarInterpolation,
} from '../../../../schemas';
import type { DimensionRole } from '../../../../shared';
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../../shared';
import { layoutPolarAxis } from './axis';
import { layoutPolarCoordinate } from './layout';

/** Polar2D 伴生单元投影通道到 `projectCell` 参数键的映射表 */
const POLAR_CELL_PROJECTION_CHANNELS: Readonly<Record<string, string>> = { 'polar.pull': 'pull' };

const EMPTY_TICKS = createEmptyTicks();

type Polar2DLayout = CoordinateLayout &
  Readonly<{
    center: Position;
    outerRadius: number;
  }>;

type Polar1DLayout = CoordinateLayout &
  Readonly<{
    center: Position;
    outerRadius: number;
    primaryAngularTicks?: TickSet;
  }>;

/** 将 guide 维度映射为极坐标定位角色 */
const axisRole = (dimension: string): string => {
  switch (dimension) {
    case 'x':
      return 'angular';
    case 'y':
      return 'radial';
    default:
      return dimension;
  }
};

const buildPolarSpokeGridLine = (
  guideFrame: Pick<PolarCoordinateFrame, 'projectMappedRoles'>,
  angle: number,
  startRadius: number,
  endRadius: number,
): ReadonlyArray<PathCommand> | null => {
  const start = guideFrame.projectMappedRoles([angle, startRadius]);
  const end = guideFrame.projectMappedRoles([angle, endRadius]);
  return start !== null && end !== null
    ? [
        { kind: 'move', to: start },
        { kind: 'line', to: end },
      ]
    : null;
};

const angularSkeleton = (scale: PositionScale, ticks: TickSet): Array<number> => {
  const angles: Array<number> = [];

  for (const value of ticks.values) {
    const angle = scale.coordinate(value);
    if (!isFiniteNumber(angle) || angles.some(existing => isPolarDirectionEqual(existing, angle))) continue;
    angles.push(angle);
  }

  return angles;
};

/** 将可见角向刻度投影为极坐标布局需要的角度、文本与外圈径向偏移（内环标签不占外圈空间） */
const polarAngularLayoutLabelsOf = (
  guide: IRPlotAxisGuide,
  scale: PositionScale,
  ticks: TickSet | undefined,
): Array<{
  angle: number;
  text: string;
  style: NonNullable<Exclude<IRPlotAxisGuide['tickLabels'], boolean>>;
  radialOffset: number;
}> => {
  if (guide.dimension !== 'x' || guide.tickLabels === false || ticks === undefined) return [];
  if (guide.placement?.kind === AxisPlacementKind.Edge && guide.placement.edge === 'inner') return [];
  const edgeOffset =
    guide.placement?.kind === AxisPlacementKind.Edge && guide.placement.edge === 'outer'
      ? Math.max(0, guide.placement.offset ?? 0)
      : 0;
  const tickLength =
    guide.ticks === undefined
      ? DEFAULT_AXIS_TICK_LENGTH
      : 'mark' in guide.ticks
        ? guide.ticks.mark !== false && guide.ticks.mark.kind === 'line'
          ? (guide.ticks.mark.length ?? DEFAULT_AXIS_TICK_LENGTH)
          : DEFAULT_AXIS_TICK_LENGTH
        : (guide.ticks.length ?? DEFAULT_AXIS_TICK_LENGTH);
  const tickLabelGap =
    typeof guide.tickLabels === 'object' ? (guide.tickLabels.gap ?? DEFAULT_AXIS_LABEL_GAP) : DEFAULT_AXIS_LABEL_GAP;
  const style = guide.tickLabels || {};
  const radialOffset = edgeOffset + tickLength + tickLabelGap;
  return ticks.values.map((value, index) => ({
    angle: scale.coordinate(value),
    text: ticks.labels[index] ?? '',
    style,
    radialOffset,
  }));
};

const polar2DGuideFrameOf = (
  startAngle: number,
  endAngle: number,
  polarFrame: PolarCoordinateFrame,
  layout: Polar2DLayout,
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined,
): PolarCoordinateFrame => {
  const angleScale = polarFrame.primary;
  const radiusScale = polarFrame.secondary;
  const activeAngleRange = angleScale.range();
  const activeRadiusRange = radiusScale.range();
  const guideAngleRange = roleRanges?.x ?? logicalRanges.x ?? activeAngleRange;
  const guideRadiusRange = roleRanges?.y ?? logicalRanges.y ?? activeRadiusRange;
  const guideStartAngle = roleRanges?.x !== undefined ? roleRanges.x[0] : startAngle;
  const guideEndAngle = roleRanges?.x !== undefined ? roleRanges.x[1] : endAngle;

  if (
    guideAngleRange[0] === activeAngleRange[0] &&
    guideAngleRange[1] === activeAngleRange[1] &&
    guideRadiusRange[0] === activeRadiusRange[0] &&
    guideRadiusRange[1] === activeRadiusRange[1] &&
    guideStartAngle === startAngle &&
    guideEndAngle === endAngle
  ) {
    return polarFrame;
  }

  return createPolarCoordinate({
    center: layout.center,
    innerRadius: Math.min(guideRadiusRange[0], guideRadiusRange[1]),
    outerRadius: Math.max(guideRadiusRange[0], guideRadiusRange[1]),
    startAngle: guideStartAngle,
    endAngle: guideEndAngle,
    interpolation: polarFrame.interpolation,
    angularSkeleton: polarFrame.angularSkeleton,
    primary:
      guideAngleRange[0] === activeAngleRange[0] && guideAngleRange[1] === activeAngleRange[1]
        ? angleScale
        : { ...angleScale, range: () => [guideAngleRange[0], guideAngleRange[1]] },
    secondary:
      guideRadiusRange[0] === activeRadiusRange[0] && guideRadiusRange[1] === activeRadiusRange[1]
        ? radiusScale
        : { ...radiusScale, range: () => [guideRadiusRange[0], guideRadiusRange[1]] },
  });
};

const polar1DGuideFrameOf = (
  polar1DFrame: Polar1DCoordinateFrame,
  skeletonTicks: TickSet,
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined,
): PolarCoordinateFrame => {
  const angleScale = polar1DFrame.primary;
  const activeAngleRange = angleScale.range();
  const guideAngleRange = roleRanges?.x ?? logicalRanges.x ?? activeAngleRange;
  const guideStartAngle = roleRanges?.x !== undefined ? roleRanges.x[0] : polar1DFrame.startAngle;
  const guideEndAngle = roleRanges?.x !== undefined ? roleRanges.x[1] : polar1DFrame.endAngle;
  const guideAngleScale: PositionScale =
    guideAngleRange[0] === activeAngleRange[0] && guideAngleRange[1] === activeAngleRange[1]
      ? angleScale
      : { ...angleScale, range: () => [guideAngleRange[0], guideAngleRange[1]] };

  return createPolarCoordinate({
    center: polar1DFrame.center,
    innerRadius: 0,
    outerRadius: polar1DFrame.radius,
    startAngle: guideStartAngle,
    endAngle: guideEndAngle,
    interpolation: polar1DFrame.continuousAngle ? PolarInterpolation.Polar : PolarInterpolation.Chord,
    angularSkeleton: angularSkeleton(angleScale, skeletonTicks),
    primary: guideAngleScale,
    secondary: guideAngleScale,
  });
};

/** Polar2D 伴生通道：扇区径向外拉距离，按非负数值解析后由 `projectCell` 消费 */
const polarPullChannel: ChannelDefinition<number> = defineChannel<number>({
  channel: 'polar.pull',
  bind: ctx => {
    if (ctx.mark.type !== PlotMark.Interval) {
      throw new RetikzPlotError('plot: channel "polar.pull" is only supported on interval marks');
    }
    return ctx.mapping.numeric({
      validateValue: value => value >= 0,
    });
  },
});

const polar2DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Polar2D,
  schema: Polar2DSchema,
  roles: ['x', 'y'],
  rolePolicies: {
    x: { rangeDirection: 'increasing' },
    y: { rangeDirection: 'increasing', includePathBaseline: true },
  },
  initialRanges: source => ({
    x: [source.startAngle, source.endAngle],
    y: null,
  }),
  projectionSchemas: {
    cell: Polar2DCellProjectionSchema,
    segment: Polar2DSegmentProjectionSchema,
  },
  channels: [polarPullChannel],
  cellProjectionChannels: POLAR_CELL_PROJECTION_CHANNELS,
  domainPadding: {
    roles: ['x', 'y'],
    measure: ({ frame, role, mappedRoles, extent, clearance }) => {
      const boundary = frame.adjustmentBoundary!;
      if (boundary.isCyclic(role)) return null;

      const range = frame.roleScales![role]!.range();

      const measure = (screenExtent: number): number => {
        if (screenExtent === 0) return 0;

        const measured = boundary.glyphExtentInRoleUnits(role, mappedRoles, screenExtent);
        if (measured === null || !Number.isFinite(measured))
          throw new RetikzPlotError(
            `polar domainPadding cannot contain glyph extent ${screenExtent} on role "${role}"`,
          );

        return measured;
      };

      if (role === 'y') {
        const angularRange = frame.roleScales!.x!.range();
        const sweep = Math.abs(angularRange[1] - angularRange[0]);
        const closed = boundary.isCyclic('x');
        const nearCenter = Math.min(...range) === 0;
        const inner = (screenExtent: number): number => {
          if (!nearCenter) return measure(screenExtent);
          if (closed) return 0;
          if (sweep <= DEFAULT_EPSILON) {
            throw new RetikzPlotError(
              'polar domainPadding requires a non-zero effective angular sweep when innerRadius is 0',
            );
          }
          return screenExtent / Math.sin(Math.min(90, sweep / 4) * DEG_TO_RAD);
        };

        return range[1] > range[0]
          ? { lower: inner(extent + clearance.lower), upper: measure(extent + clearance.upper) }
          : { lower: measure(extent + clearance.lower), upper: inner(extent + clearance.upper) };
      }

      return { lower: measure(extent + clearance.lower), upper: measure(extent + clearance.upper) };
    },
  },
  layout: (source, ctx): Polar2DLayout => {
    const { startAngle, endAngle, innerRadius } = source;
    const angleScale = ctx.roles.x!.scale;
    const layoutAngularLabels = ctx.axes.flatMap(axis =>
      polarAngularLayoutLabelsOf(axis.guide, angleScale, axis.visibleTicks),
    );
    const layout = layoutPolarCoordinate({
      size: ctx.size,
      bounds: ctx.plotAreaOverride,
      angularLabels: layoutAngularLabels,
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: ctx.reserve,
      margin: ctx.margin,
    });
    const innerRadiusUnits = innerRadius * layout.outerRadius;
    return {
      plotArea: layout.plotArea,
      center: layout.center,
      outerRadius: layout.outerRadius,
      ranges: {
        x: [startAngle, endAngle],
        y: [innerRadiusUnits, layout.outerRadius],
      },
    };
  },
  createFrame: (source, layout, ctx) => {
    const { startAngle, endAngle } = source;
    const angleScale = ctx.scales.x!;
    const radiusScale = ctx.scales.y!;
    const primaryAngularTicks =
      ctx.axes.find(axis => axis.guide.dimension === 'x')?.candidateTicks ??
      ctx.collectedAxisTicksByRole.x ??
      angleScale.ticks();
    const interpolation =
      source.interpolation ??
      (ctx.continuities.x === PositionScaleContinuity.Continuous ? PolarInterpolation.Polar : PolarInterpolation.Chord);
    const skeletonAngles = angularSkeleton(angleScale, primaryAngularTicks);
    const [radiusRangeStart, radiusRangeEnd] = radiusScale.range();
    return createPolarCoordinate({
      center: layout.center,
      innerRadius: Math.min(radiusRangeStart, radiusRangeEnd),
      outerRadius: Math.max(radiusRangeStart, radiusRangeEnd),
      startAngle,
      endAngle,
      interpolation,
      angularSkeleton: skeletonAngles,
      primary: angleScale,
      secondary: radiusScale,
    });
  },
  guides: {
    axisRoleName: axisRole,
    layoutAxes: (
      source,
      frame,
      layout,
      { axes, logicalRanges, fontSize, labelGap, textMeasurer, roleRanges }: CoordinateAxisLayoutContext,
    ): Array<CoordinateAxisLayout | null> => {
      const guideFrame = polar2DGuideFrameOf(
        source.startAngle,
        source.endAngle,
        frame as PolarCoordinateFrame,
        layout,
        logicalRanges,
        roleRanges,
      );
      return axes.map(({ guide, visibleTicks }) => {
        if (guide.dimension !== 'x' && guide.dimension !== 'y') return null;
        const isAngular = guide.dimension === 'x';
        const guideContext: PolarGuideContext = {
          textMeasurer,
          fontSize,
          labelGap,
          angularTicks: isAngular ? visibleTicks : EMPTY_TICKS,
          radialTicks: isAngular ? EMPTY_TICKS : visibleTicks,
        };
        return layoutPolarAxis(guide, guideContext, guideFrame);
      });
    },
    projectGridLine: (
      source,
      frame,
      layout,
      { role, coordinate: projected, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (!isFiniteNumber(projected)) return null;
      const guideFrame = polar2DGuideFrameOf(
        source.startAngle,
        source.endAngle,
        frame as PolarCoordinateFrame,
        layout,
        logicalRanges,
        roleRanges,
      );
      if (role === 'x') {
        // 分类间方向也沿 chord 边界投影，避免端点网格伸到外接圆
        return buildPolarSpokeGridLine(guideFrame, projected, guideFrame.innerRadius, guideFrame.outerRadius);
      }
      if (role === 'y') {
        if (projected <= 0) return null;
        return buildPolarFixedRadiusCurve(guideFrame, projected);
      }
      return null;
    },
  },
});

const polar1DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Polar1D,
  schema: Polar1DSchema,
  roles: ['x'],
  rolePolicies: {
    x: { rangeDirection: 'increasing' },
  },
  initialRanges: coordinate => ({
    x: [coordinate.startAngle, coordinate.endAngle],
  }),
  domainPadding: {
    roles: ['x'],
    measure: ({ frame, role, mappedRoles, extent, clearance }) => {
      const boundary = frame.adjustmentBoundary!;
      if (boundary.isCyclic(role)) return null;

      const measure = (screenExtent: number): number => {
        if (screenExtent === 0) return 0;

        const measured = boundary.glyphExtentInRoleUnits(role, mappedRoles, screenExtent);
        if (measured === null || !Number.isFinite(measured)) {
          throw new RetikzPlotError(
            `polar domainPadding cannot contain glyph extent ${screenExtent} on role "${role}"`,
          );
        }

        return measured;
      };

      return {
        lower: measure(extent + clearance.lower),
        upper: measure(extent + clearance.upper),
      };
    },
  },
  layout: (coordinate, ctx): Polar1DLayout => {
    const { startAngle, endAngle } = coordinate;
    const angleScale = ctx.roles.x!.scale;
    const layoutAngularLabels = ctx.axes.flatMap(axis =>
      polarAngularLayoutLabelsOf(axis.guide, angleScale, axis.visibleTicks),
    );
    const layout = layoutPolarCoordinate({
      size: ctx.size,
      bounds: ctx.plotAreaOverride,
      angularLabels: layoutAngularLabels,
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: ctx.reserve,
      margin: ctx.margin,
    });
    const primaryAngularTicks = ctx.axes.find(axis => axis.guide.dimension === 'x')?.candidateTicks;
    return {
      plotArea: layout.plotArea,
      center: layout.center,
      outerRadius: layout.outerRadius,
      ranges: { x: [startAngle, endAngle] },
      ...(primaryAngularTicks !== undefined ? { primaryAngularTicks } : {}),
    };
  },
  createFrame: (coordinate, layout, ctx) => {
    const { radius: radiusFraction, startAngle, endAngle } = coordinate;
    const radius = radiusFraction * layout.outerRadius;
    const continuousAngle = ctx.continuities.x === PositionScaleContinuity.Continuous;
    return createPolar1DCoordinate({
      center: layout.center,
      radius,
      startAngle,
      endAngle,
      continuousAngle,
      primary: ctx.scales.x!,
    });
  },
  guides: {
    axisRoleName: axisRole,
    layoutAxes: (
      _coordinate,
      frame,
      layout,
      { axes, logicalRanges, fontSize, labelGap, textMeasurer, roleRanges }: CoordinateAxisLayoutContext,
    ): Array<CoordinateAxisLayout | null> => {
      const polar1DFrame = frame as Polar1DCoordinateFrame;
      const skeletonTicks =
        axes.find(axis => axis.guide.dimension === 'x')?.candidateTicks ??
        layout.primaryAngularTicks ??
        polar1DFrame.primary.ticks();
      const guideFrame = polar1DGuideFrameOf(polar1DFrame, skeletonTicks, logicalRanges, roleRanges);
      return axes.map(({ guide, visibleTicks }) => {
        if (guide.dimension !== 'x') return null;
        const guideContext: PolarGuideContext = {
          textMeasurer,
          fontSize,
          labelGap,
          angularTicks: visibleTicks,
          radialTicks: EMPTY_TICKS,
        };
        return layoutPolarAxis(guide, guideContext, guideFrame);
      });
    },
    projectGridLine: (
      _coordinate,
      frame,
      layout,
      { role, coordinate: projected, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (role !== 'x' || !isFiniteNumber(projected)) return null;
      const polar1DFrame = frame as Polar1DCoordinateFrame;
      const skeletonTicks = layout.primaryAngularTicks ?? polar1DFrame.primary.ticks();
      const guideFrame = polar1DGuideFrameOf(polar1DFrame, skeletonTicks, logicalRanges, roleRanges);
      return buildPolarSpokeGridLine(guideFrame, projected, 0, guideFrame.outerRadius);
    },
  },
});

/** 极坐标内置坐标系 definitions */
export const POLAR_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  polar2DCoordinateDefinition,
  polar1DCoordinateDefinition,
];
