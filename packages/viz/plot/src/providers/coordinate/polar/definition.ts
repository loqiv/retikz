import type { PathCommand, TextBlockMetrics } from '@retikz/core';
import type { NumericRange, Position } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  ChannelDefinition,
  CoordinateGridProjectionContext,
  CoordinateLayout,
  CoordinateRoleCapability,
  PositionScale,
  TickSet,
} from '../../../contract';
import { defineChannel, defineCoordinate, PositionScaleContinuity } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotAxisGuide } from '../../../schemas';
import {
  AxisPlacementKind,
  BuiltinPlotCoordinate,
  Polar1DSchema,
  Polar2DCellProjectionOptionsSchema,
  Polar2DSchema,
  Polar2DSegmentProjectionOptionsSchema,
  PolarInterpolation,
} from '../../../schemas';
import type { DimensionRole } from '../../../shared';
import { assembleAxisLayout, sampleAxisVisibleTicks } from '../../guide';
import { buildPolarAxisGeometry } from './axis';
import { isPolarDirectionEqual } from './chord';
import { buildPolarFixedRadiusCurve, createPolar1DCoordinate, createPolarCoordinate } from './frame';
import { layoutPolarCoordinate } from './layout';
import type { Polar1DCoordinateFrame, PolarCoordinateFrame } from './types';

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

const buildPolarSpokeGridLine = (
  guideFrame: Pick<PolarCoordinateFrame, 'projectPoint'>,
  angle: number,
  startRadius: number,
  endRadius: number,
): ReadonlyArray<PathCommand> | null => {
  const start = guideFrame.projectPoint([angle, startRadius]);
  const end = guideFrame.projectPoint([angle, endRadius]);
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
    const angle = scale.map(value);
    if (!isFiniteNumber(angle) || angles.some(existing => isPolarDirectionEqual(existing, angle))) continue;
    angles.push(angle);
  }

  return angles;
};

const isOuterAngularAxis = (guide: IRPlotAxisGuide): boolean =>
  guide.dimension === 'x' && !(guide.placement?.kind === AxisPlacementKind.Edge && guide.placement.edge === 'inner');

const polar2DGuideFrameOf = (
  startAngle: number,
  endAngle: number,
  polarFrame: PolarCoordinateFrame,
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined,
): PolarCoordinateFrame => {
  const angleScale = polarFrame.roles.x.scale;
  const radiusScale = polarFrame.roles.y.scale;
  const activeAngleRange = angleScale.range;
  const activeRadiusRange = radiusScale.range;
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
    center: polarFrame.center,
    innerRadius: Math.min(guideRadiusRange[0], guideRadiusRange[1]),
    outerRadius: Math.max(guideRadiusRange[0], guideRadiusRange[1]),
    startAngle: guideStartAngle,
    endAngle: guideEndAngle,
    interpolation: polarFrame.interpolation,
    angularSkeleton: polarFrame.angularSkeleton,
    primary:
      guideAngleRange[0] === activeAngleRange[0] && guideAngleRange[1] === activeAngleRange[1]
        ? angleScale
        : { ...angleScale, range: [guideAngleRange[0], guideAngleRange[1]] },
    secondary:
      guideRadiusRange[0] === activeRadiusRange[0] && guideRadiusRange[1] === activeRadiusRange[1]
        ? radiusScale
        : { ...radiusScale, range: [guideRadiusRange[0], guideRadiusRange[1]] },
  });
};

const polar1DGuideFrameOf = (
  polar1DFrame: Polar1DCoordinateFrame,
  skeletonTicks: TickSet,
  logicalRanges: Readonly<Partial<Record<DimensionRole, NumericRange>>>,
  roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined,
): PolarCoordinateFrame => {
  const angleScale = polar1DFrame.roles.x.scale;
  const activeAngleRange = angleScale.range;
  const guideAngleRange = roleRanges?.x ?? logicalRanges.x ?? activeAngleRange;
  const guideStartAngle = roleRanges?.x !== undefined ? roleRanges.x[0] : polar1DFrame.startAngle;
  const guideEndAngle = roleRanges?.x !== undefined ? roleRanges.x[1] : polar1DFrame.endAngle;
  const guideAngleScale: PositionScale =
    guideAngleRange[0] === activeAngleRange[0] && guideAngleRange[1] === activeAngleRange[1]
      ? angleScale
      : { ...angleScale, range: [guideAngleRange[0], guideAngleRange[1]] };

  return createPolarCoordinate({
    center: polar1DFrame.center,
    innerRadius: 0,
    outerRadius: polar1DFrame.radius,
    startAngle: guideStartAngle,
    endAngle: guideEndAngle,
    interpolation: polar1DFrame.interpolation,
    angularSkeleton: angularSkeleton(angleScale, skeletonTicks),
    primary: guideAngleScale,
    secondary: guideAngleScale,
  });
};

const measurePolarScreenExtent = (
  roleCapability: Pick<CoordinateRoleCapability, 'screenExtentToRoleUnits'>,
  role: DimensionRole,
  mappedValues: ReadonlyArray<number>,
  screenExtent: number,
): number => {
  if (screenExtent === 0) return 0;

  const measured = roleCapability.screenExtentToRoleUnits!(mappedValues, screenExtent);
  if (measured === null || !Number.isFinite(measured)) {
    throw new RetikzPlotError(`polar domainPadding cannot contain glyph extent ${screenExtent} on role "${role}"`);
  }

  return measured;
};

const layoutPolarFromContext = (
  spec: Readonly<{
    startAngle: number;
    endAngle: number;
    interpolation?: PolarInterpolation;
    axisRadiusScale?: number;
  }>,
  ctx: Parameters<NonNullable<typeof polar2DCoordinateDefinition.layout>>[1],
) => {
  const angleScale = ctx.scales.x;
  const hasFixedRadialSpan = ctx.roleRanges?.y !== undefined || ctx.fixedRangeRoles?.includes('y') === true;
  const outerAngularAxes =
    ctx.plotAreaOverride !== undefined || hasFixedRadialSpan || angleScale === undefined
      ? []
      : ctx.axes.filter(axis => isOuterAngularAxis(axis.guide));

  if (angleScale === undefined || outerAngularAxes.length === 0) {
    return layoutPolarCoordinate({
      size: ctx.size,
      bounds: ctx.plotAreaOverride,
      reserve: ctx.reserve,
      margin: ctx.margin,
    });
  }

  const effectiveAngleRange = ctx.roleRanges?.x ?? angleScale.range;
  const guideStartAngle = ctx.roleRanges?.x !== undefined ? ctx.roleRanges.x[0] : spec.startAngle;
  const guideEndAngle = ctx.roleRanges?.x !== undefined ? ctx.roleRanges.x[1] : spec.endAngle;
  const guideAngleScale: PositionScale =
    effectiveAngleRange[0] === angleScale.range[0] && effectiveAngleRange[1] === angleScale.range[1]
      ? angleScale
      : { ...angleScale, range: [effectiveAngleRange[0], effectiveAngleRange[1]] };
  const interpolation =
    spec.interpolation ??
    (angleScale.continuity === PositionScaleContinuity.Continuous
      ? PolarInterpolation.Polar
      : PolarInterpolation.Chord);
  const skeletonAngles = angularSkeleton(angleScale, outerAngularAxes[0].candidateTicks);
  const sampledAxes = outerAngularAxes.map(axis => ({
    guide: axis.guide,
    visibleTicks: sampleAxisVisibleTicks(axis.candidateTicks, axis.guide.ticks, value => guideAngleScale.map(value)),
    baselineMeasureCache: new Map<string, TextBlockMetrics>(),
  }));

  return layoutPolarCoordinate({
    size: ctx.size,
    bounds: ctx.plotAreaOverride,
    reserve: ctx.reserve,
    margin: ctx.margin,
    axisRadiusScale: spec.axisRadiusScale ?? 1,
    assembleOuterAngularAxes: (center, axisRadius) => {
      const trialFrame = createPolarCoordinate({
        center,
        innerRadius: 0,
        outerRadius: axisRadius,
        startAngle: guideStartAngle,
        endAngle: guideEndAngle,
        interpolation,
        angularSkeleton: skeletonAngles,
        primary: guideAngleScale,
        secondary: guideAngleScale,
      });
      return sampledAxes.map(({ guide, visibleTicks, baselineMeasureCache }) => {
        const geometry = buildPolarAxisGeometry(guide, trialFrame);
        return assembleAxisLayout(guide, visibleTicks, guideAngleScale, geometry, {
          ...ctx,
          includeTitle: false,
          baselineMeasureCache,
        });
      });
    },
  });
};

/** Polar2D 伴生通道：扇区径向外拉距离，按非负数值解析后由 `projectCell` 消费 */
const polarPullChannel: ChannelDefinition<number> = defineChannel<number>({
  channel: 'polar.pull',
  bind: ctx =>
    ctx.mapping.numeric({
      validateValue: value => value >= 0,
    }),
});

const polar2DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Polar2D,
  schema: Polar2DSchema,
  roles: ['x', 'y'],
  initialRanges: source => ({
    x: [source.startAngle, source.endAngle],
    y: null,
  }),
  projection: {
    cell: Polar2DCellProjectionOptionsSchema,
    segment: Polar2DSegmentProjectionOptionsSchema,
    cellChannels: {
      pull: polarPullChannel,
    },
  },
  domainPadding: {
    roles: ['x', 'y'],
    measure: ({ frame, role, mappedValues, extent, clearance }) => {
      const roleCapability = frame.roles[role]!;
      if (roleCapability.cyclic === true) return null;

      const range = roleCapability.scale!.range;
      const measure = (screenExtent: number): number =>
        measurePolarScreenExtent(roleCapability, role, mappedValues, screenExtent);

      if (role === 'y') {
        const angularRange = frame.roles.x.scale!.range;
        const sweep = Math.abs(angularRange[1] - angularRange[0]);
        const closed = frame.roles.x.cyclic === true;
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
    const { startAngle, endAngle, innerRadius, interpolation } = source;
    const layout = layoutPolarFromContext({ startAngle, endAngle, interpolation, axisRadiusScale: 1 }, ctx);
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
      (angleScale.continuity === PositionScaleContinuity.Continuous
        ? PolarInterpolation.Polar
        : PolarInterpolation.Chord);
    const skeletonAngles = angularSkeleton(angleScale, primaryAngularTicks);
    const [radiusRangeStart, radiusRangeEnd] = radiusScale.range;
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
    projectAxis: (source, frame, _layout, { axis, logicalRanges, roleRanges }) => {
      const guideFrame = polar2DGuideFrameOf(
        source.startAngle,
        source.endAngle,
        frame as PolarCoordinateFrame,
        logicalRanges,
        roleRanges,
      );
      return buildPolarAxisGeometry(axis.guide, guideFrame);
    },
    projectGridLine: (
      source,
      frame,
      _layout,
      { role, mappedValue, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (!isFiniteNumber(mappedValue)) return null;
      const guideFrame = polar2DGuideFrameOf(
        source.startAngle,
        source.endAngle,
        frame as PolarCoordinateFrame,
        logicalRanges,
        roleRanges,
      );
      if (role === 'x') {
        // 分类间方向也沿 chord 边界投影，避免端点网格伸到外接圆
        return buildPolarSpokeGridLine(guideFrame, mappedValue, guideFrame.innerRadius, guideFrame.outerRadius);
      }
      if (role === 'y') {
        if (mappedValue <= 0) return null;
        return buildPolarFixedRadiusCurve(guideFrame, mappedValue);
      }
      return null;
    },
  },
});

const polar1DCoordinateDefinition = defineCoordinate({
  type: BuiltinPlotCoordinate.Polar1D,
  schema: Polar1DSchema,
  roles: ['x'],
  initialRanges: coordinate => ({
    x: [coordinate.startAngle, coordinate.endAngle],
  }),
  projection: {
    segment: Polar2DSegmentProjectionOptionsSchema,
  },
  domainPadding: {
    roles: ['x'],
    measure: ({ frame, role, mappedValues, extent, clearance }) => {
      const roleCapability = frame.roles[role]!;
      if (roleCapability.cyclic === true) return null;

      return {
        lower: measurePolarScreenExtent(roleCapability, role, mappedValues, extent + clearance.lower),
        upper: measurePolarScreenExtent(roleCapability, role, mappedValues, extent + clearance.upper),
      };
    },
  },
  layout: (coordinate, ctx): Polar1DLayout => {
    const { startAngle, endAngle, radius, interpolation } = coordinate;
    const layout = layoutPolarFromContext({ startAngle, endAngle, interpolation, axisRadiusScale: radius }, ctx);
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
    const angleScale = ctx.scales.x!;
    const primaryAngularTicks =
      ctx.axes.find(axis => axis.guide.dimension === 'x')?.candidateTicks ??
      ctx.collectedAxisTicksByRole.x ??
      angleScale.ticks();
    const interpolation =
      coordinate.interpolation ??
      (angleScale.continuity === PositionScaleContinuity.Continuous
        ? PolarInterpolation.Polar
        : PolarInterpolation.Chord);
    const skeletonAngles = angularSkeleton(angleScale, primaryAngularTicks);
    return createPolar1DCoordinate({
      center: layout.center,
      radius,
      startAngle,
      endAngle,
      interpolation,
      angularSkeleton: skeletonAngles,
      primary: angleScale,
    });
  },
  guides: {
    projectAxis: (_coordinate, frame, _layout, { axis, logicalRanges, roleRanges }) => {
      const guideFrame = polar1DGuideFrameOf(
        frame as Polar1DCoordinateFrame,
        axis.candidateTicks,
        logicalRanges,
        roleRanges,
      );
      return buildPolarAxisGeometry(axis.guide, guideFrame);
    },
    projectGridLine: (
      _coordinate,
      frame,
      layout,
      { role, mappedValue, logicalRanges, roleRanges }: CoordinateGridProjectionContext,
    ): ReadonlyArray<PathCommand> | null => {
      if (role !== 'x' || !isFiniteNumber(mappedValue)) return null;
      const polar1DFrame = frame as Polar1DCoordinateFrame;
      const skeletonTicks = layout.primaryAngularTicks ?? polar1DFrame.roles.x.scale.ticks();
      const guideFrame = polar1DGuideFrameOf(polar1DFrame, skeletonTicks, logicalRanges, roleRanges);
      return buildPolarSpokeGridLine(guideFrame, mappedValue, 0, guideFrame.outerRadius);
    },
  },
});

/** 极坐标内置坐标系 definitions */
export const POLAR_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  polar2DCoordinateDefinition,
  polar1DCoordinateDefinition,
];
