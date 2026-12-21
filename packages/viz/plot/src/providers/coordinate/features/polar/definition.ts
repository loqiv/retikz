import { DEG_TO_RAD, isFiniteNumber } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  CoordinateDefinition,
  GuideContext,
  PositionScale,
  TickSet,
} from '../../../../contract';
import { PositionScaleContinuity } from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { IRPlotCoordinate, IRPlotPolar1DCoordinate } from '../../../../schemas';
import {
  BuiltinPlotCoordinate,
  BuiltinPlotScale,
  Polar1DSchema,
  Polar2DSchema,
  PolarInterpolation,
} from '../../../../schemas';
import { guideTextSourceProps } from '../../../../shared';
import { assertUniqueAxisPlacement, createEmptyTicks } from '../../_shared';
import { createPolarCoordinate, isPolarDirectionEqual, createPolar1DCoordinate } from './frame';
import { layoutPolarCoordinate } from './layout';

const EMPTY_TICKS = createEmptyTicks();

const DEFAULT_START_ANGLE = Polar2DSchema.shape.startAngle.parse(undefined);
const DEFAULT_END_ANGLE = Polar2DSchema.shape.endAngle.parse(undefined);
const DEFAULT_INNER_RADIUS = Polar2DSchema.shape.innerRadius.parse(undefined);

type Polar2DCoordinate = Extract<IRPlotCoordinate, { type: typeof BuiltinPlotCoordinate.Polar2D }>;

/** guide 维度 → 极坐标定位角色 */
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

/** 连续角轴需要段内采样弯弧；分类角轴类别间无中间值，走弦 */
const isContinuousAngleScale = (scaleType: string): boolean =>
  scaleType === BuiltinPlotScale.Linear ||
  scaleType === BuiltinPlotScale.Time ||
  scaleType === BuiltinPlotScale.Log ||
  scaleType === BuiltinPlotScale.Pow ||
  scaleType === BuiltinPlotScale.Sqrt ||
  scaleType === BuiltinPlotScale.Symlog ||
  scaleType === BuiltinPlotScale.Radial;

const angularSkeleton = (scale: PositionScale, ticks: TickSet): Array<number> => {
  const angles: Array<number> = [];

  for (const value of ticks.values) {
    const angle = scale.coordinate(value);
    if (!isFiniteNumber(angle) || angles.some(existing => isPolarDirectionEqual(existing, angle))) continue;
    angles.push(angle);
  }

  return angles;
};

/** 将可见角向刻度投影为极坐标布局需要的角度与文本 */
const polarAngularLayoutLabelsOf = (
  scale: PositionScale,
  ticks: TickSet | undefined,
): Array<{ angle: number; text: string }> =>
  ticks?.values.map((value, index) => ({ angle: scale.coordinate(value), text: ticks.labels[index] ?? '' })) ?? [];

const polar2DCoordinateDefinition: CoordinateDefinition<Polar2DCoordinate> = {
  type: BuiltinPlotCoordinate.Polar2D,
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
        const inner = (screenExtent: number): number =>
          nearCenter
            ? closed
              ? 0
              : screenExtent / Math.sin(Math.min(90, sweep / 4) * DEG_TO_RAD)
            : measure(screenExtent);

        return range[1] > range[0]
          ? { lower: inner(extent + clearance.lower), upper: measure(extent + clearance.upper) }
          : { lower: measure(extent + clearance.lower), upper: inner(extent + clearance.upper) };
      }

      return { lower: measure(extent + clearance.lower), upper: measure(extent + clearance.upper) };
    },
  },
  schema: Polar2DSchema,
  roles: ['x', 'y'],
  scaleBinding: {
    read: coordinate => ({ x: coordinate.angle, y: coordinate.radius }),
    bind: (coordinate, scaleNames) => ({
      ...coordinate,
      ...(scaleNames.x === undefined ? {} : { angle: scaleNames.x }),
      ...(scaleNames.y === undefined ? {} : { radius: scaleNames.y }),
    }),
  },
  resolve: (source, ctx) => {
    const coordinate = {
      ...source,
      startAngle: source.startAngle ?? DEFAULT_START_ANGLE,
      endAngle: source.endAngle ?? DEFAULT_END_ANGLE,
      innerRadius: source.innerRadius ?? DEFAULT_INNER_RADIUS,
    };
    const angleValues = ctx.collectPositionValues('x', { axis: 'primary' });
    const radiusValues = ctx.collectPositionValues('y', { axis: 'secondary', includeBaseline: true });
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.angle, angleValues);
    const radiusScaleDef = ctx.resolveScaleForRole('y', coordinate.radius, radiusValues);
    ctx.assertBaselineScaleCompatible(radiusScaleDef.type, ctx.marks, 'y');

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);
    const angularAxis = ctx.axisGuides.find(guide => guide.dimension === 'x');
    const radialAxis = ctx.axisGuides.find(guide => guide.dimension === 'y');

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [coordinate.startAngle, coordinate.endAngle]);
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularTicks: TickSet | undefined = angularAxis
      ? (ctx.collectAxisTicks('x') ??
        ctx.resolveGuideTicks(angleScale, angularAxis.ticks, angularAxis.tickLabels || undefined))
      : undefined;
    const layoutAngularTicks = angularAxis
      ? ctx.sampleVisibleGuideTicks(angularTicks ?? EMPTY_TICKS, angularAxis.ticks, value =>
          angleScale.coordinate(value),
        )
      : undefined;

    const layout = layoutPolarCoordinate({
      size: { width: ctx.width, height: ctx.height },
      angularLabels:
        angularAxis && angularAxis.tickLabels !== false
          ? polarAngularLayoutLabelsOf(angleScale, layoutAngularTicks).map(label => ({
              ...label,
              node: { type: 'node' as const, ...guideTextSourceProps(angularAxis.tickLabels || {}) },
            }))
          : [],
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: ctx.layoutReserve,
      margin: ctx.margin,
    });

    const innerRadiusUnits = coordinate.innerRadius * layout.outerRadius;
    const radiusScale = ctx.buildPositionScale(radiusScaleDef, radiusValues, [innerRadiusUnits, layout.outerRadius]);
    const radiusRangeOverride = ctx.roleRangeOverrides?.y;
    if (radiusRangeOverride !== undefined) radiusScale.setRange([radiusRangeOverride[0], radiusRangeOverride[1]]);
    const radialTicks: TickSet | undefined = radialAxis
      ? (ctx.collectAxisTicks('y') ??
        ctx.resolveGuideTicks(radiusScale, radialAxis.ticks, radialAxis.tickLabels || undefined))
      : undefined;

    const visibleAngularTicks = angularAxis
      ? ctx.sampleVisibleGuideTicks(angularTicks ?? EMPTY_TICKS, angularAxis.ticks, value =>
          angleScale.coordinate(value),
        )
      : undefined;
    const visibleRadialTicks = radialAxis
      ? ctx.sampleVisibleGuideTicks(radialTicks ?? EMPTY_TICKS, radialAxis.ticks, value =>
          radiusScale.coordinate(value),
        )
      : undefined;

    const [radiusRangeStart, radiusRangeEnd] = radiusScale.range();
    const frameInnerRadius = Math.min(radiusRangeStart, radiusRangeEnd);
    const frameOuterRadius = Math.max(radiusRangeStart, radiusRangeEnd);
    const frame = createPolarCoordinate({
      center: layout.center,
      innerRadius: frameInnerRadius,
      outerRadius: frameOuterRadius,
      startAngle: coordinate.startAngle,
      endAngle: coordinate.endAngle,
      interpolation:
        coordinate.interpolation ??
        (ctx.resolvePositionScaleContinuity(angleScaleDef) === PositionScaleContinuity.Continuous
          ? PolarInterpolation.Polar
          : PolarInterpolation.Chord),
      angularSkeleton: angularSkeleton(angleScale, angularTicks ?? angleScale.ticks()),
      primary: angleScale,
      secondary: radiusScale,
    });

    const guideContext: GuideContext = {
      textMeasurer: ctx.textMeasurer,
      plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
      projectX: angleScale,
      projectY: radiusScale,
      xTicks: visibleAngularTicks ?? EMPTY_TICKS,
      yTicks: visibleRadialTicks ?? EMPTY_TICKS,
      fontSize: ctx.fontSize,
      labelGap: ctx.labelGap,
      frame,
      angularTicks: visibleAngularTicks ?? EMPTY_TICKS,
      radialTicks: visibleRadialTicks ?? EMPTY_TICKS,
    };
    const lowered = ctx.axisGuides.map(guide => ctx.lowerGuide(guide, guideContext, ctx.provenance));

    return {
      frame,
      plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
      gridLayers: lowered.flatMap(layer => (layer.gridLayer ? [layer.gridLayer] : [])),
      axisLayers: lowered.flatMap(layer => (layer.axisLayer ? [layer.axisLayer] : [])),
    };
  },
};

const polar1DCoordinateDefinition: CoordinateDefinition<IRPlotPolar1DCoordinate> = {
  type: BuiltinPlotCoordinate.Polar1D,
  schema: Polar1DSchema,
  roles: ['x'],
  scaleBinding: {
    read: coordinate => ({ x: coordinate.angle }),
    bind: (coordinate, scaleNames) => ({
      ...coordinate,
      ...(scaleNames.x === undefined ? {} : { angle: scaleNames.x }),
    }),
  },
  resolve: (coordinate, ctx) => {
    const radiusFraction = coordinate.radius ?? 1;
    const startAngle = coordinate.startAngle ?? 0;
    const endAngle = coordinate.endAngle ?? 360;
    const angleValues = ctx.collectPositionValues('x', { axis: 'primary' });
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.angle, angleValues);

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);
    const angularAxis = ctx.axisGuides.find(guide => guide.dimension === 'x');

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [startAngle, endAngle]);
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularTicks: TickSet | undefined = angularAxis
      ? (ctx.collectAxisTicks('x') ??
        ctx.resolveGuideTicks(angleScale, angularAxis.ticks, angularAxis.tickLabels || undefined))
      : undefined;
    const visibleAngularTicks = angularAxis
      ? ctx.sampleVisibleGuideTicks(angularTicks ?? EMPTY_TICKS, angularAxis.ticks, value =>
          angleScale.coordinate(value),
        )
      : undefined;

    const layout = layoutPolarCoordinate({
      size: { width: ctx.width, height: ctx.height },
      angularLabels:
        angularAxis && angularAxis.tickLabels !== false
          ? polarAngularLayoutLabelsOf(angleScale, visibleAngularTicks).map(label => ({
              ...label,
              node: { type: 'node' as const, ...guideTextSourceProps(angularAxis.tickLabels || {}) },
            }))
          : [],
      text: { fontSize: ctx.fontSize, measure: ctx.textMeasurer },
      reserve: ctx.layoutReserve,
      margin: ctx.margin,
    });

    const radius = radiusFraction * layout.outerRadius;
    const continuousAngle = isContinuousAngleScale(angleScaleDef.type);
    const frame = createPolar1DCoordinate({
      center: layout.center,
      radius,
      startAngle,
      endAngle,
      continuousAngle,
      primary: angleScale,
    });

    const guidePolarCoordinate = createPolarCoordinate({
      center: layout.center,
      innerRadius: 0,
      outerRadius: radius,
      startAngle,
      endAngle,
      interpolation: continuousAngle ? PolarInterpolation.Polar : PolarInterpolation.Chord,
      angularSkeleton: angularSkeleton(angleScale, angularTicks ?? angleScale.ticks()),
      primary: angleScale,
      secondary: angleScale,
    });
    const guideContext: GuideContext = {
      textMeasurer: ctx.textMeasurer,
      plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
      projectX: angleScale,
      projectY: angleScale,
      xTicks: visibleAngularTicks ?? EMPTY_TICKS,
      yTicks: EMPTY_TICKS,
      fontSize: ctx.fontSize,
      labelGap: ctx.labelGap,
      frame: guidePolarCoordinate,
      angularTicks: visibleAngularTicks ?? EMPTY_TICKS,
      radialTicks: EMPTY_TICKS,
    };
    const lowered = ctx.axisGuides.map(guide => ctx.lowerGuide(guide, guideContext, ctx.provenance));

    return {
      frame,
      plotArea: { x: 0, y: 0, width: ctx.width, height: ctx.height },
      gridLayers: [],
      axisLayers: lowered.flatMap(layer => (layer.axisLayer ? [layer.axisLayer] : [])),
    };
  },
};

/** 极坐标内置坐标系 definitions */
export const POLAR_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  polar2DCoordinateDefinition,
  polar1DCoordinateDefinition,
] as ReadonlyArray<AnyCoordinateDefinition>;
