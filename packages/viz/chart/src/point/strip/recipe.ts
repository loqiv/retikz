import { BuiltinDataScale } from '@retikz/data';
import {
  PlotGuide,
  PositionScaleContinuity,
  readCoordinateScaleNames,
  resolvePlotViewCoordinates,
  resolvePositionScaleDescriptor,
} from '@retikz/plot';
import type { IRPlotCoordinateOperation, IRPlotGuide, IRPlotScaleOperation } from '@retikz/plot';

import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type {
  ChartGuideDefaultsResolveContext,
  ChartRecipeDefinition,
  ChartRecipeResolveContext,
} from '../../_chart/contract';
import type { ChartEncodingSlotDescriptor } from '../../_chart/resolve';
import {
  chartAxisGuidesOf,
  chartCartesian2DOf,
  chartRecipeId,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import type { IRChartRecipeGuides } from '../../_chart/schemas';
import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import { pointSlotDescriptorsOf, pointPropertySlots, resolvePointScaleDefaults, buildSizeGuide } from '../_shared';
import { PointChartType } from '../constants';
import { resolveStripPointMark, stripMarkDefinition } from './mark';
import type { IRStripChart, IRStripChartProperties } from './schema';
import { StripChartSchema } from './schema';

/** Strip exact schema、调度与消费检查共用的 encoding 顺序 */
const stripChartEncodingSlots = ['x', 'y', 'color', 'size', 'opacity', 'shape', 'row', 'column', 'facet'] as const;

const stripPropertySlots = [...pointPropertySlots, 'jitter', 'domainPadding'] as const;

const stripXScaleName = chartRecipeId(PointChartType.Strip, 'scale.x');

const stripSlotDescriptors: ReadonlyArray<ChartEncodingSlotDescriptor<(typeof stripChartEncodingSlots)[number]>> =
  pointSlotDescriptorsOf(PointChartType.Strip).map(descriptor =>
    descriptor.slot === 'x'
      ? {
          ...descriptor,
          scale: {
            family: 'position',
            positionRole: 'x',
            recipeFallback: { name: stripXScaleName, type: BuiltinDataScale.Point },
          },
        }
      : descriptor,
  );

const invalidStripTopology = (message: string, path: ReadonlyArray<string | number>): RetikzChartError =>
  new RetikzChartError({
    code: RetikzChartErrorCode.ResolvePlotInvalid,
    message,
    details: { path },
  });

const resolveScaleContinuity = (
  scale: IRPlotScaleOperation,
  registries: ChartGuideDefaultsResolveContext['registries'],
): 'continuous' | 'discrete' => {
  const definition = registries.scales.get(scale.type);
  if (definition === undefined) {
    throw invalidStripTopology(`Strip position scale type "${scale.type}" is not registered`, ['recipe', 'encodings']);
  }

  const descriptor = resolvePositionScaleDescriptor(scale.type, {
    positionScaleDescriptors: registries.positionScaleDescriptors,
  });
  if (descriptor === undefined) {
    throw invalidStripTopology(`Strip scale "${scale.name}" must use a position Scale Definition`, [
      'recipe',
      'encodings',
    ]);
  }

  return descriptor.continuity;
};

const resolveCoordinateContinuity = (
  coordinate: IRPlotCoordinateOperation,
  scaleByName: ReadonlyMap<string, IRPlotScaleOperation>,
  registries: ChartGuideDefaultsResolveContext['registries'],
): Readonly<Record<'x' | 'y', 'continuous' | 'discrete'>> => {
  const coordinateDefinition = registries.coordinates.get(coordinate.type);
  if (coordinateDefinition === undefined) {
    throw invalidStripTopology(`Strip coordinate type "${coordinate.type}" is not registered`, ['coordinate']);
  }

  const scaleNames = readCoordinateScaleNames(coordinateDefinition, coordinate);
  const continuityByRole: Partial<Record<'x' | 'y', 'continuous' | 'discrete'>> = {};

  for (const role of ['x', 'y'] as const) {
    const scaleName = scaleNames[role];
    const scale = scaleName === undefined ? undefined : scaleByName.get(scaleName);
    if (scale === undefined) {
      throw invalidStripTopology(`Strip ${role} role must resolve to a named position scale`, [
        'recipe',
        'encodings',
        role,
        'scale',
      ]);
    }

    continuityByRole[role] = resolveScaleContinuity(scale, registries);
  }

  return continuityByRole as Readonly<Record<'x' | 'y', 'continuous' | 'discrete'>>;
};

const resolveStripContinuityByRole = (
  context: ChartGuideDefaultsResolveContext,
): Readonly<Record<'x' | 'y', 'continuous' | 'discrete'>> => {
  const coordinates =
    context.spatial.coordinate !== undefined
      ? [context.spatial.coordinate]
      : context.spatial.view !== undefined
        ? resolvePlotViewCoordinates(context.spatial.view).map(entry => entry.coordinate)
        : [];
  if (coordinates.length === 0) {
    throw invalidStripTopology('Strip requires a coordinate with x and y scale bindings', ['plotExtension', 'view']);
  }

  const scaleByName = new Map(context.scales.map(scale => [scale.name, scale]));
  const [first, ...rest] = coordinates.map(coordinate =>
    resolveCoordinateContinuity(coordinate, scaleByName, context.registries),
  );
  if (rest.some(item => item.x !== first.x || item.y !== first.y)) {
    throw invalidStripTopology('Strip view coordinates must share the same discrete and continuous roles', [
      'plotExtension',
      'view',
    ]);
  }

  return first;
};

/** 验证 Strip scale topology，并让默认 grid 只跟随 continuous role */
const resolveStripGuideDefaults = (context: ChartGuideDefaultsResolveContext): ReadonlyArray<IRPlotGuide> => {
  const continuityByRole = resolveStripContinuityByRole(context);
  const continuousRoles = (['x', 'y'] as const).filter(
    role => continuityByRole[role] === PositionScaleContinuity.Continuous,
  );
  const discreteRoles = (['x', 'y'] as const).filter(
    role => continuityByRole[role] === PositionScaleContinuity.Discrete,
  );
  if (continuousRoles.length !== 1 || discreteRoles.length !== 1) {
    throw invalidStripTopology(
      'Strip requires exactly one discrete (e.g. "point" or "band") and one continuous (e.g. "linear", "log", "pow", "sqrt", or "time") position scale; default scales are x="point" and y="linear"',
      ['recipe', 'encodings'],
    );
  }

  if (context.source.plotExtension?.guides !== undefined) return context.guides;

  const continuousRole = continuousRoles[0];
  const guides = resolveChartGuideDefaults(context);
  const grid = (context.source.recipe.guides as IRChartRecipeGuides | undefined)?.grid;

  return guides.map(guide => {
    if (guide.type !== PlotGuide.Axis || (guide.dimension !== 'x' && guide.dimension !== 'y')) return guide;

    const { grid: previousGrid, ...guideWithoutGrid } = guide;
    const { dimension } = guideWithoutGrid;
    void previousGrid;
    if (dimension !== continuousRole) return { ...guideWithoutGrid, grid: false };

    return grid === undefined ? guideWithoutGrid : { ...guideWithoutGrid, grid };
  });
};

/** Strip Chart 的内建 semantic recipe Definition */
export const stripChartDefinition: ChartRecipeDefinition<IRStripChart> = defineChartRecipe({
  family: ChartType.Point,
  chartType: PointChartType.Strip,
  encodingSlots: stripChartEncodingSlots,
  schema: StripChartSchema,
  consumes: {
    encodings: stripChartEncodingSlots,
    properties: stripPropertySlots,
  },
  marks: [
    {
      definition: stripMarkDefinition,
      inherit: {
        encodings: ['x', 'y', 'color', 'size', 'opacity', 'shape'],
        properties: [...pointPropertySlots, 'jitter'],
      },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(context, stripChartEncodingSlots, stripSlotDescriptors);
    const spatial = chartSpatialResolutionOf(PointChartType.Strip, context.encodings);

    return spatial === undefined ? resolution : { ...resolution, spatial };
  },
  resolve: (context: ChartRecipeResolveContext) => {
    const slots = chartSlotsOf(context);
    const properties = slots.properties as IRStripChartProperties;
    const mark = resolveStripPointMark(slots.encodings, properties);
    const sizeGuide = buildSizeGuide(slots.encodings);
    const cartesian = chartCartesian2DOf(PointChartType.Strip);
    const scales = [
      { value: { type: BuiltinDataScale.Point, name: stripXScaleName }, replaceable: true },
      { value: cartesian.scales[1], replaceable: true },
    ];
    const guides = [...chartAxisGuidesOf(), ...(sizeGuide === undefined ? [] : [sizeGuide])];

    return {
      scaffold: {
        scales,
        spatial: { coordinate: cartesian.coordinate, replaceable: true },
        guides: { value: guides, replaceable: true },
      },
      semanticMarks: [{ kind: PointChartType.Strip, plotMarks: [mark] }],
    };
  },
  resolveScaleDefaults: resolvePointScaleDefaults,
  resolveGuideDefaults: resolveStripGuideDefaults,
});
