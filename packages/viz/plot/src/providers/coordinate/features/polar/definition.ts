import type { PathCommand } from '@retikz/core';
import type { NumericRange } from '@retikz/math';
import { DEFAULT_EPSILON, DEG_TO_RAD, isFiniteNumber } from '@retikz/math';

import type {
  AnyCoordinateDefinition,
  ChannelDefinition,
  CoordinateAxisLayout,
  CoordinateAxisLayoutContext,
  CoordinateDefinition,
  CoordinateGridLineContext,
  PositionScale,
  TickSet,
} from '../../../../contract';
import { defineChannel, PositionScaleContinuity } from '../../../../contract';
import { RetikzPlotError } from '../../../../error';
import type { PolarCoordinateFrame, PolarGuideContext } from '../../../../geometry';
import {
  buildPolarFixedRadiusCurve,
  createEmptyTicks,
  createPolar1DCoordinate,
  createPolarCoordinate,
  isPolarDirectionEqual,
} from '../../../../geometry';
import type { IRPlotAxisGuide, IRPlotCoordinate, IRPlotPolar1DCoordinate } from '../../../../schemas';
import {
  AxisPlacementKind,
  BuiltinPlotCoordinate,
  hasExplicitGuideTickSource,
  PlotMark,
  Polar1DSchema,
  Polar2DCellProjectionSchema,
  Polar2DSchema,
  Polar2DSegmentProjectionSchema,
  PolarInterpolation,
} from '../../../../schemas';
import type { DimensionRole } from '../../../../shared';
import { DEFAULT_AXIS_LABEL_GAP, DEFAULT_AXIS_TICK_LENGTH } from '../../../../shared';
import { resolveNumericChannel } from '../../../channel';
import { assertUniqueAxisPlacement } from '../../_shared';
import { layoutPolarAxis } from './axis';
import { layoutPolarCoordinate } from './layout';

/** Polar2D 伴生单元投影通道到 `projectCell` 参数键的映射表 */
const POLAR_CELL_PROJECTION_CHANNELS: Readonly<Record<string, string>> = { 'polar.pull': 'pull' };

const EMPTY_TICKS = createEmptyTicks();

const DEFAULT_START_ANGLE = Polar2DSchema.shape.startAngle.parse(undefined);
const DEFAULT_END_ANGLE = Polar2DSchema.shape.endAngle.parse(undefined);
const DEFAULT_INNER_RADIUS = Polar2DSchema.shape.innerRadius.parse(undefined);
const DEFAULT_POLAR_1D_RADIUS = Polar1DSchema.shape.radius.parse(undefined);
const DEFAULT_POLAR_1D_START_ANGLE = Polar1DSchema.shape.startAngle.parse(undefined);
const DEFAULT_POLAR_1D_END_ANGLE = Polar1DSchema.shape.endAngle.parse(undefined);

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
  schema: Polar2DSchema,
  roles: ['x', 'y'],
  resolve: (source, ctx) => {
    const coordinate = {
      ...source,
      startAngle: source.startAngle ?? DEFAULT_START_ANGLE,
      endAngle: source.endAngle ?? DEFAULT_END_ANGLE,
      innerRadius: source.innerRadius ?? DEFAULT_INNER_RADIUS,
    };
    const angleValues = ctx.collectRoleValues('x');
    const radiusValues = ctx.collectRoleValues('y', { includeBaseline: true });
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.x, angleValues);
    const radiusScaleDef = ctx.resolveScaleForRole('y', coordinate.y, radiusValues);
    ctx.assertBaselineScaleCompatible(radiusScaleDef.type);

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);
    const angularCollected = ctx.axisTicksByRole?.x;

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [coordinate.startAngle, coordinate.endAngle]);
    const layoutAngleRange = angleScale.range();
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularTicksByGuide = ctx.axisGuides.map(guide =>
      guide.dimension === 'x'
        ? !hasExplicitGuideTickSource(guide.ticks) && angularCollected !== undefined
          ? angularCollected
          : ctx.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined)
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
      reserve: ctx.reserve,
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

    const guideFrameFor = (roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined) => {
      const guideAngleRange = roleRanges?.x ?? layoutAngleRange;
      const guideRadiusRange = roleRanges?.y ?? layoutRadiusRange;
      const guideStartAngle = roleRanges?.x !== undefined ? roleRanges.x[0] : coordinate.startAngle;
      const guideEndAngle = roleRanges?.x !== undefined ? roleRanges.x[1] : coordinate.endAngle;
      const activeAngleRange = angleScale.range();
      const activeRadiusRange = radiusScale.range();
      if (
        guideAngleRange[0] === activeAngleRange[0] &&
        guideAngleRange[1] === activeAngleRange[1] &&
        guideRadiusRange[0] === activeRadiusRange[0] &&
        guideRadiusRange[1] === activeRadiusRange[1] &&
        guideStartAngle === coordinate.startAngle &&
        guideEndAngle === coordinate.endAngle
      ) {
        return polarFrame;
      }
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
    let cachedDefaultGuideFrame: ReturnType<typeof createPolarCoordinate> | undefined;
    let cachedOverrideKey: string | undefined;
    let cachedOverrideFrame: ReturnType<typeof createPolarCoordinate> | undefined;
    const resolveGuideFrame = (roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined) => {
      if (roleRanges === undefined || (roleRanges.x === undefined && roleRanges.y === undefined)) {
        cachedDefaultGuideFrame ??= guideFrameFor(undefined);
        return cachedDefaultGuideFrame;
      }
      const key = `${roleRanges.x?.[0] ?? ''},${roleRanges.x?.[1] ?? ''}|${roleRanges.y?.[0] ?? ''},${roleRanges.y?.[1] ?? ''}`;
      if (cachedOverrideKey === key && cachedOverrideFrame !== undefined) return cachedOverrideFrame;
      cachedOverrideKey = key;
      cachedOverrideFrame = guideFrameFor(roleRanges);
      return cachedOverrideFrame;
    };

    return {
      frame: polarFrame,
      plotArea: layout.plotArea,
      guides: {
        axisRoleName: axisRole,
        layoutAxes: ({
          guides,
          fontSize,
          labelGap,
          textMeasurer,
          axisTicksByRole,
          roleRanges,
        }: CoordinateAxisLayoutContext): Array<CoordinateAxisLayout | null> => {
          const guideFrame = resolveGuideFrame(roleRanges);
          return guides.map(guide => {
            if (guide.dimension !== 'x' && guide.dimension !== 'y') return null;
            const isAngular = guide.dimension === 'x';
            const scale = isAngular ? angleScale : radiusScale;
            const collected = isAngular ? axisTicksByRole?.x : axisTicksByRole?.y;
            const candidateTicks =
              !hasExplicitGuideTickSource(guide.ticks) && collected !== undefined
                ? collected
                : ctx.resolveGuideTicks(scale, guide.ticks, guide.tickLabels || undefined);
            const visibleTicks = ctx.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
              scale.coordinate(value),
            );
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
        projectGridLine: ({
          role,
          coordinate: projected,
          roleRanges,
        }: CoordinateGridLineContext): ReadonlyArray<PathCommand> | null => {
          if (!isFiniteNumber(projected)) return null;
          const guideFrame = resolveGuideFrame(roleRanges);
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
    };
  },
};

const polar1DCoordinateDefinition: CoordinateDefinition<IRPlotPolar1DCoordinate> = {
  type: BuiltinPlotCoordinate.Polar1D,
  schema: Polar1DSchema,
  roles: ['x'],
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
  resolve: (coordinate, ctx) => {
    const radiusFraction = coordinate.radius ?? DEFAULT_POLAR_1D_RADIUS;
    const startAngle = coordinate.startAngle ?? DEFAULT_POLAR_1D_START_ANGLE;
    const endAngle = coordinate.endAngle ?? DEFAULT_POLAR_1D_END_ANGLE;
    const angleValues = ctx.collectRoleValues('x');
    const angleScaleDef = ctx.resolveScaleForRole('x', coordinate.x, angleValues);

    assertUniqueAxisPlacement(ctx.axisGuides, axisRole);

    const angleScale = ctx.buildPositionScale(angleScaleDef, angleValues, [startAngle, endAngle]);
    const layoutAngleRange = angleScale.range();
    const angleRangeOverride = ctx.roleRangeOverrides?.x;
    if (angleRangeOverride !== undefined) angleScale.setRange([angleRangeOverride[0], angleRangeOverride[1]]);
    const angularCollected = ctx.axisTicksByRole?.x;
    const angularTicksByGuide = ctx.axisGuides.map(guide =>
      guide.dimension === 'x'
        ? !hasExplicitGuideTickSource(guide.ticks) && angularCollected !== undefined
          ? angularCollected
          : ctx.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined)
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
      reserve: ctx.reserve,
      margin: ctx.margin,
    });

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
    const guidePolarCoordinateFor = (roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined) => {
      const guideAngleRange = roleRanges?.x ?? layoutAngleRange;
      const guideStartAngle = roleRanges?.x !== undefined ? roleRanges.x[0] : polar1DFrame.startAngle;
      const guideEndAngle = roleRanges?.x !== undefined ? roleRanges.x[1] : polar1DFrame.endAngle;
      const activeAngleRange = angleScale.range();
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
        angularSkeleton: defaultSkeletonAngles,
        primary: guideAngleScale,
        secondary: guideAngleScale,
      });
    };
    let cachedDefaultGuideFrame: ReturnType<typeof createPolarCoordinate> | undefined;
    let cachedOverrideKey: string | undefined;
    let cachedOverrideFrame: ReturnType<typeof createPolarCoordinate> | undefined;
    const resolveGuideFrame = (roleRanges: Partial<Record<DimensionRole, NumericRange>> | undefined) => {
      if (roleRanges === undefined || roleRanges.x === undefined) {
        cachedDefaultGuideFrame ??= guidePolarCoordinateFor(undefined);
        return cachedDefaultGuideFrame;
      }
      const key = `${roleRanges.x[0]},${roleRanges.x[1]}`;
      if (cachedOverrideKey === key && cachedOverrideFrame !== undefined) return cachedOverrideFrame;
      cachedOverrideKey = key;
      cachedOverrideFrame = guidePolarCoordinateFor(roleRanges);
      return cachedOverrideFrame;
    };

    return {
      frame: polar1DFrame,
      plotArea: layout.plotArea,
      guides: {
        axisRoleName: axisRole,
        layoutAxes: ({
          guides,
          fontSize,
          labelGap,
          textMeasurer,
          axisTicksByRole,
          roleRanges,
        }: CoordinateAxisLayoutContext): Array<CoordinateAxisLayout | null> => {
          const guideFrame = resolveGuideFrame(roleRanges);
          return guides.map(guide => {
            if (guide.dimension !== 'x') return null;
            const candidateTicks =
              !hasExplicitGuideTickSource(guide.ticks) && axisTicksByRole?.x !== undefined
                ? axisTicksByRole.x
                : ctx.resolveGuideTicks(angleScale, guide.ticks, guide.tickLabels || undefined);
            const visibleTicks = ctx.sampleVisibleGuideTicks(candidateTicks, guide.ticks, value =>
              angleScale.coordinate(value),
            );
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
        projectGridLine: ({
          role,
          coordinate: projected,
          roleRanges,
        }: CoordinateGridLineContext): ReadonlyArray<PathCommand> | null => {
          if (role !== 'x' || !isFiniteNumber(projected)) return null;
          const guideFrame = resolveGuideFrame(roleRanges);
          return buildPolarSpokeGridLine(guideFrame, projected, 0, guideFrame.outerRadius);
        },
      },
    };
  },
};

/** 极坐标内置坐标系 definitions */
export const POLAR_COORDINATES: ReadonlyArray<AnyCoordinateDefinition> = [
  polar2DCoordinateDefinition,
  polar1DCoordinateDefinition,
] as ReadonlyArray<AnyCoordinateDefinition>;
