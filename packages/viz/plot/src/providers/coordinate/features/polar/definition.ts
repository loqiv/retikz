import type { IRScope } from '@retikz/core';
import type { NumericRange } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  ChannelDefinition,
  CoordinateAxisLoweringContext,
  CoordinateDefinition,
  CoordinateGridLoweringContext,
  DimensionRole,
  PositionScale,
  TickSet,
} from '../../../../contract';
import { defineChannel, PositionScaleContinuity } from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { IRPlotAxisGuide, IRPlotCoordinate, IRPlotPolar1DCoordinate } from '../../../../schemas';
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
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../../shared';
import { resolveNumericChannel } from '../../../channel';
import type { AxisGridTickResolvers } from '../../_shared';
import { addMarginReserve, assertUniqueAxisPlacement, createEmptyTicks } from '../../_shared';
import { lowerPolarAngularGrid, lowerPolarAxis, lowerPolarRadialGrid } from './axis';
import {
  createPolar1DCoordinate,
  createPolarCoordinate,
  isPolarDirectionEqual,
  POLAR_CELL_PROJECTION_CHANNELS,
} from './frame';
import { layoutPolarCoordinate } from './layout';
import type { PolarGuideContext } from './types';

const EMPTY_TICKS = createEmptyTicks();

const DEFAULT_START_ANGLE = Polar2DSchema.shape.startAngle.parse(undefined);
const DEFAULT_END_ANGLE = Polar2DSchema.shape.endAngle.parse(undefined);
const DEFAULT_INNER_RADIUS = Polar2DSchema.shape.innerRadius.parse(undefined);

type Polar2DCoordinate = Extract<IRPlotCoordinate, { type: typeof BuiltinPlotCoordinate.Polar2D }>;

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
    guide.ticks === undefined ? DEFAULT_AXIS_TICK_LENGTH : (guide.ticks.length ?? DEFAULT_AXIS_TICK_LENGTH);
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

/** Polar2D 伴生通道：扇区径向外拉距离，按非负数值解析后由 `projectCell` 消费 */
const polarPullChannel: ChannelDefinition<number> = defineChannel<number>({
  channel: 'polar.pull',
  resolve: (context, binding, _target, mark) => {
    if (mark.type !== PlotMark.Interval) {
      throw new RetikzPlotError('plot: channel "polar.pull" is only supported on interval marks');
    }
    return resolveNumericChannel(context, binding, 'polar.pull', {
      validateValue: value => value >= 0,
    });
  },
});

const polar2DCoordinateDefinition: CoordinateDefinition<Polar2DCoordinate> = {
  type: BuiltinPlotCoordinate.Polar2D,
  projectionSchemas: {
    cell: Polar2DCellProjectionSchema,
    segment: Polar2DSegmentProjectionSchema,
  },
  channels: [polarPullChannel],
  cellProjectionChannels: POLAR_CELL_PROJECTION_CHANNELS,
  domainPadding: {
    roles: ['x', 'y'],
    measure: ({ frame, role, mappedRoles, extent, clearance }) => {
      const boundary = frame.placementBoundary!;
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
  schema: Polar2DSchema,
  roles: ['x', 'y'],
  resolve: (source, ctx) => {
    const coordinate = {
      ...source,
      startAngle: source.startAngle ?? DEFAULT_START_ANGLE,
      endAngle: source.endAngle ?? DEFAULT_END_ANGLE,
      innerRadius: source.innerRadius ?? DEFAULT_INNER_RADIUS,
    };
    const angleValues = ctx.collectPositionValues('x', { axis: 'primary' });
    const radiusValues = ctx.collectPositionValues('y', { axis: 'secondary', includeBaseline: true });
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.x, angleValues);
    const radiusScaleDef = ctx.resolveScaleForRole('y', coordinate.y, radiusValues);
    ctx.assertBaselineScaleCompatible(radiusScaleDef.type, ctx.marks);

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);
    const angularCollected = ctx.collectAxisTicks('x');

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [coordinate.startAngle, coordinate.endAngle]);
    const layoutAngleRange = angleScale.range();
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularTicksByGuide = ctx.axisGuides.map(guide =>
      guide.dimension === 'x'
        ? (angularCollected ?? ctx.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined))
        : undefined,
    );
    const visibleAngularTicksByGuide = ctx.axisGuides.map((guide, index) => {
      const ticks = angularTicksByGuide[index];
      return ticks === undefined
        ? undefined
        : ctx.sampleVisibleGuideTicks(ticks, guide.ticks, value => angleScale.coordinate(value));
    });
    const layoutAngularLabels = ctx.axisGuides.flatMap((guide, index) =>
      polarAngularLayoutLabelsOf(guide, angleScale, visibleAngularTicksByGuide[index]),
    );

    const layout = layoutPolarCoordinate({
      size: { width: ctx.width, height: ctx.height },
      bounds: ctx.plotAreaOverride,
      angularLabels: layoutAngularLabels,
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: addMarginReserve(ctx.legendReserve, addMarginReserve(ctx.layoutReserve, ctx.guideReserve)),
      margin: ctx.margin,
    });

    const innerRadiusUnits = coordinate.innerRadius * layout.outerRadius;
    const radiusScale = ctx.buildPositionScale(radiusScaleDef, radiusValues, [innerRadiusUnits, layout.outerRadius]);
    const layoutRadiusRange = radiusScale.range();
    const radiusRangeOverride = ctx.roleRangeOverrides?.y;
    if (radiusRangeOverride !== undefined) radiusScale.setRange([radiusRangeOverride[0], radiusRangeOverride[1]]);

    const primaryAngularTicks = angularTicksByGuide.find(ticks => ticks !== undefined);
    const interpolation =
      coordinate.interpolation ??
      (ctx.resolvePositionScaleContinuity(angleScaleDef) === PositionScaleContinuity.Continuous
        ? PolarInterpolation.Polar
        : PolarInterpolation.Chord);
    const skeletonAngles = angularSkeleton(angleScale, primaryAngularTicks ?? angleScale.ticks());

    const tickResolvers: AxisGridTickResolvers = {
      resolveGuideTicks: ctx.resolveGuideTicks,
      sampleVisibleGuideTicks: ctx.sampleVisibleGuideTicks,
    };
    const [radiusRangeStart, radiusRangeEnd] = radiusScale.range();
    const frameInnerRadius = Math.min(radiusRangeStart, radiusRangeEnd);
    const frameOuterRadius = Math.max(radiusRangeStart, radiusRangeEnd);
    const polarFrame = createPolarCoordinate({
      center: layout.center,
      innerRadius: frameInnerRadius,
      outerRadius: frameOuterRadius,
      startAngle: coordinate.startAngle,
      endAngle: coordinate.endAngle,
      interpolation,
      angularSkeleton: skeletonAngles,
      primary: angleScale,
      secondary: radiusScale,
    });

    const guideFrameFor = (guideRoleRangeOverrides: Partial<Record<DimensionRole, NumericRange>> | undefined) => {
      if (guideRoleRangeOverrides === undefined) return polarFrame;
      const guideAngleRange = guideRoleRangeOverrides.x ?? layoutAngleRange;
      const guideRadiusRange = guideRoleRangeOverrides.y ?? layoutRadiusRange;
      const guideStartAngle =
        guideRoleRangeOverrides.x !== undefined ? guideRoleRangeOverrides.x[0] : coordinate.startAngle;
      const guideEndAngle =
        guideRoleRangeOverrides.x !== undefined ? guideRoleRangeOverrides.x[1] : coordinate.endAngle;
      const activeAngleRange = angleScale.range();
      const activeRadiusRange = radiusScale.range();
      return createPolarCoordinate({
        center: layout.center,
        innerRadius: Math.min(guideRadiusRange[0], guideRadiusRange[1]),
        outerRadius: Math.max(guideRadiusRange[0], guideRadiusRange[1]),
        startAngle: guideStartAngle,
        endAngle: guideEndAngle,
        interpolation,
        angularSkeleton: skeletonAngles,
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

    const frame = {
      ...polarFrame,
      lowerAxis: ({
        guides,
        fontSize,
        labelGap,
        textMeasurer,
        axisTicksByRole,
        guideRoleRangeOverrides,
        provenance,
      }: CoordinateAxisLoweringContext): Array<IRScope | null> => {
        assertUniqueAxisPlacement(guides, axisRole);
        const guideFrame = guideFrameFor(guideRoleRangeOverrides);
        return guides.map(guide => {
          if (guide.dimension !== 'x' && guide.dimension !== 'y') return null;
          const isAngular = guide.dimension === 'x';
          const scale = isAngular ? angleScale : radiusScale;
          const collected = isAngular ? axisTicksByRole?.x : axisTicksByRole?.y;
          const candidateTicks =
            collected ?? tickResolvers.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
          const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
            scale.coordinate(value),
          );
          const guideContext: PolarGuideContext = {
            textMeasurer,
            fontSize,
            labelGap,
            angularTicks: isAngular ? visibleTicks : EMPTY_TICKS,
            radialTicks: isAngular ? EMPTY_TICKS : visibleTicks,
            tickResolvers,
          };
          return lowerPolarAxis(guide, guideContext, guideFrame, provenance);
        });
      },
      lowerGrid: ({
        guides,
        axisTicksByRole,
        guideRoleRangeOverrides,
        provenance,
      }: CoordinateGridLoweringContext): Array<IRScope> => {
        assertUniqueAxisPlacement(guides, axisRole);
        const guideFrame = guideFrameFor(guideRoleRangeOverrides);
        const layers: Array<IRScope> = [];
        for (const guide of guides) {
          if (!guide.grid) continue;
          if (guide.dimension !== 'x' && guide.dimension !== 'y') continue;
          const isAngular = guide.dimension === 'x';
          const scale = isAngular ? angleScale : radiusScale;
          const collected = isAngular ? axisTicksByRole?.x : axisTicksByRole?.y;
          const candidateTicks =
            collected ?? tickResolvers.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
          const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
            scale.coordinate(value),
          );
          const gridInput = { guide, frame: guideFrame, ticks: visibleTicks, tickResolvers, context: provenance };
          const layer = isAngular ? lowerPolarAngularGrid(gridInput) : lowerPolarRadialGrid(gridInput);
          if (layer !== null) layers.push(layer);
        }
        return layers;
      },
    };

    return { frame, plotArea: layout.plotArea };
  },
};

const polar1DCoordinateDefinition: CoordinateDefinition<IRPlotPolar1DCoordinate> = {
  type: BuiltinPlotCoordinate.Polar1D,
  schema: Polar1DSchema,
  roles: ['x'],
  domainPadding: {
    roles: ['x'],
    measure: ({ frame, role, mappedRoles, extent, clearance }) => {
      const boundary = frame.placementBoundary!;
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
  resolve: (coordinate, ctx) => {
    const radiusFraction = coordinate.radius ?? 1;
    const startAngle = coordinate.startAngle ?? 0;
    const endAngle = coordinate.endAngle ?? 360;
    const angleValues = ctx.collectPositionValues('x', { axis: 'primary' });
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.x, angleValues);

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [startAngle, endAngle]);
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularCollected = ctx.collectAxisTicks('x');
    const angularTicksByGuide = ctx.axisGuides.map(guide =>
      guide.dimension === 'x'
        ? (angularCollected ?? ctx.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined))
        : undefined,
    );
    const visibleAngularTicksByGuide = ctx.axisGuides.map((guide, index) => {
      const ticks = angularTicksByGuide[index];
      return ticks === undefined
        ? undefined
        : ctx.sampleVisibleGuideTicks(ticks, guide.ticks, value => angleScale.coordinate(value));
    });
    const layoutAngularLabels = ctx.axisGuides.flatMap((guide, index) =>
      polarAngularLayoutLabelsOf(guide, angleScale, visibleAngularTicksByGuide[index]),
    );

    const layout = layoutPolarCoordinate({
      size: { width: ctx.width, height: ctx.height },
      bounds: ctx.plotAreaOverride,
      angularLabels: layoutAngularLabels,
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: addMarginReserve(ctx.legendReserve, addMarginReserve(ctx.layoutReserve, ctx.guideReserve)),
      margin: ctx.margin,
    });

    const tickResolvers: AxisGridTickResolvers = {
      resolveGuideTicks: ctx.resolveGuideTicks,
      sampleVisibleGuideTicks: ctx.sampleVisibleGuideTicks,
    };
    const radius = radiusFraction * layout.outerRadius;
    const continuousAngle = ctx.resolvePositionScaleContinuity(angleScaleDef) === PositionScaleContinuity.Continuous;
    const polar1DFrame = createPolar1DCoordinate({
      center: layout.center,
      radius,
      startAngle,
      endAngle,
      continuousAngle,
      primary: angleScale,
    });
    const primaryAngularTicks = angularTicksByGuide.find(ticks => ticks !== undefined);
    const defaultSkeletonAngles = angularSkeleton(angleScale, primaryAngularTicks ?? angleScale.ticks());
    const guidePolarCoordinateFor = (skeletonAngles: Array<number>) =>
      createPolarCoordinate({
        center: polar1DFrame.center,
        innerRadius: 0,
        outerRadius: polar1DFrame.radius,
        startAngle: polar1DFrame.startAngle,
        endAngle: polar1DFrame.endAngle,
        interpolation: polar1DFrame.continuousAngle ? PolarInterpolation.Polar : PolarInterpolation.Chord,
        angularSkeleton: skeletonAngles,
        primary: angleScale,
        secondary: angleScale,
      });

    const frame = {
      ...polar1DFrame,
      lowerAxis: ({
        guides,
        fontSize,
        labelGap,
        textMeasurer,
        axisTicksByRole,
        provenance,
      }: CoordinateAxisLoweringContext): Array<IRScope | null> => {
        assertUniqueAxisPlacement(guides, axisRole);
        return guides.map(guide => {
          if (guide.dimension !== 'x') return null;
          const candidateTicks =
            axisTicksByRole?.x ??
            tickResolvers.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined);
          const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
            angleScale.coordinate(value),
          );
          const guideContext: PolarGuideContext = {
            textMeasurer,
            fontSize,
            labelGap,
            angularTicks: visibleTicks,
            radialTicks: EMPTY_TICKS,
            tickResolvers,
          };
          return lowerPolarAxis(guide, guideContext, guidePolarCoordinateFor(defaultSkeletonAngles), provenance);
        });
      },
      lowerGrid: ({ guides, axisTicksByRole, provenance }: CoordinateGridLoweringContext): Array<IRScope> => {
        assertUniqueAxisPlacement(guides, axisRole);
        const guideFrame = guidePolarCoordinateFor(defaultSkeletonAngles);
        const layers: Array<IRScope> = [];
        for (const guide of guides) {
          if (!guide.grid) continue;
          if (guide.dimension !== 'x') continue;
          const candidateTicks =
            axisTicksByRole?.x ??
            tickResolvers.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined);
          const visibleTicks = tickResolvers.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
            angleScale.coordinate(value),
          );
          const layer = lowerPolarAngularGrid({
            guide,
            frame: guideFrame,
            ticks: visibleTicks,
            tickResolvers,
            context: provenance,
          });
          if (layer !== null) layers.push(layer);
        }
        return layers;
      },
    };

    return { frame, plotArea: layout.plotArea };
  },
};

/** 极坐标内置坐标系 definitions */
export const POLAR_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  polar2DCoordinateDefinition,
  polar1DCoordinateDefinition,
] as ReadonlyArray<AnyCoordinateDefinition>;
