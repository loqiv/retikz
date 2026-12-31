import { BuiltinDataScale } from '@retikz/data';
import { resolveUniqueId } from '@retikz/foundation';
import type { JsonObject } from '@retikz/foundation';
import type { IRPlotGuide, IRPlotOrdinalScale, IRPlotScaleOperation } from '@retikz/plot';
import { OrdinalScaleSchema, PlotGuide, PlotMark } from '@retikz/plot';

import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type { ChartRecipeDefinition, ChartRecipeResolveContext } from '../../_chart/contract';
import type { ChartEncodingSlotDescriptor } from '../../_chart/resolve';
import {
  chartRecipeId,
  chartResolutionOf,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import { pointPositionSlotDescriptorsOf, resolvePointScaleDefaults } from '../_shared';
import { PointChartType } from '../constants';
import { getConnectedScatterColorMode, connectedScatterMarkDefinition, resolveConnectedScatterMarkGroup } from './mark';
import type { IRConnectedScatterChart } from './schema';
import { ConnectedScatterChartSchema } from './schema';

const DEFAULT_RANGE_INDEX = OrdinalScaleSchema.shape.rangeIndex.unwrap().parse({});

const isOrdinalScale = (scale: IRPlotScaleOperation): scale is IRPlotOrdinalScale =>
  scale.type === BuiltinDataScale.Ordinal;

/** Connected Scatter exact schema、调度与消费检查共用的 encoding 顺序 */
const connectedScatterChartEncodingSlots = ['x', 'y', 'order', 'series', 'row', 'column', 'facet'] as const;

const markPropertySlots = ['point', 'path', 'colorMode'] as const;

const propertySlots = [...markPropertySlots, 'domainPadding', 'autoPadding'] as const;

const seriesScaleName = chartRecipeId(PointChartType.ConnectedScatter, 'scale.series');

const resolveMarkColorScaleNames = (
  baseName: string,
  occupied: ReadonlySet<string>,
): Readonly<{ pointScale: string; pathScale: string }> => {
  const taken = new Set(occupied);
  const pointScale = resolveUniqueId(`${baseName}.point`, taken);
  taken.add(pointScale);
  const pathScale = resolveUniqueId(`${baseName}.path`, taken);

  return { pointScale, pathScale };
};

const descriptors: ReadonlyArray<ChartEncodingSlotDescriptor<(typeof connectedScatterChartEncodingSlots)[number]>> = [
  ...pointPositionSlotDescriptorsOf(PointChartType.ConnectedScatter),
  { slot: 'order' },
  {
    slot: 'series',
    scale: {
      family: 'channel',
      type: BuiltinDataScale.Ordinal,
      recipeFallback: { name: seriesScaleName, type: BuiltinDataScale.Ordinal },
    },
  },
];

/** Connected Scatter Chart 的内建 semantic recipe Definition */
export const connectedScatterChartDefinition: ChartRecipeDefinition<IRConnectedScatterChart> = defineChartRecipe({
  family: ChartType.Point,
  chartType: PointChartType.ConnectedScatter,
  encodingSlots: connectedScatterChartEncodingSlots,
  schema: ConnectedScatterChartSchema,
  consumes: { encodings: connectedScatterChartEncodingSlots, properties: propertySlots },
  marks: [
    {
      definition: connectedScatterMarkDefinition,
      inherit: { encodings: ['x', 'y', 'order', 'series'], properties: [...markPropertySlots, 'autoPadding'] },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(context, connectedScatterChartEncodingSlots, descriptors);
    const spatial = chartSpatialResolutionOf(PointChartType.ConnectedScatter, context.encodings);
    let encodings = resolution.encodings;

    if (
      getConnectedScatterColorMode(context.source.recipe.properties) === 'mark' &&
      Object.hasOwn(encodings, 'series')
    ) {
      const series = encodings.series as JsonObject;
      const baseName = typeof series.scale === 'string' ? series.scale : seriesScaleName;
      const occupied = new Set<string>([
        chartRecipeId(PointChartType.ConnectedScatter, 'scale.x'),
        chartRecipeId(PointChartType.ConnectedScatter, 'scale.y'),
        seriesScaleName,
        ...resolution.scales.map(scale => scale.name),
        ...(resolution.extensionScales ?? context.source.plotExtension?.scales ?? []).map(scale => scale.name),
      ]);
      const { pointScale, pathScale } = resolveMarkColorScaleNames(baseName, occupied);
      encodings = { ...encodings, series: { ...series, pointScale, pathScale } };
    }

    return { ...resolution, encodings, ...(spatial === undefined ? {} : { spatial }) };
  },
  resolve: (context: ChartRecipeResolveContext) => {
    const slots = chartSlotsOf(context);
    const hasSeries = Object.hasOwn(slots.encodings, 'series');
    const guides: Array<IRPlotGuide> = hasSeries ? [{ type: PlotGuide.Legend, channel: 'color' }] : [];

    return chartResolutionOf(
      PointChartType.ConnectedScatter,
      [
        {
          kind: PointChartType.ConnectedScatter,
          plotMarks: resolveConnectedScatterMarkGroup(slots.encodings, slots.properties, context.palette),
        },
      ],
      {
        scales: hasSeries ? [{ type: BuiltinDataScale.Ordinal, name: seriesScaleName }] : [],
        guides,
      },
    );
  },
  resolveScaleDefaults: context => {
    const scales = resolvePointScaleDefaults(context);
    if (
      getConnectedScatterColorMode(context.source.recipe.properties) !== 'mark' ||
      context.source.recipe.encodings.series === undefined
    )
      return scales;

    const series = context.encodings.encodings.series as
      | { scale?: string; pointScale?: string; pathScale?: string }
      | string
      | undefined;
    const name = typeof series === 'string' ? seriesScaleName : (series?.scale ?? seriesScaleName);
    const original = scales.find(scale => scale.name === name);
    if (original === undefined || !isOrdinalScale(original)) {
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolvePlotInvalid,
        message: 'Connected Scatter mark colors require an ordinal series scale',
        details: { path: ['recipe', 'encodings', 'series', 'scale'] },
      });
    }

    const step = original.rangeIndex?.step ?? DEFAULT_RANGE_INDEX.step;
    const offset = original.rangeIndex?.offset ?? DEFAULT_RANGE_INDEX.offset;
    const occupied = new Set(scales.map(scale => scale.name));
    const fallbackNames = resolveMarkColorScaleNames(name, occupied);
    const pointScale =
      typeof series === 'object' && typeof series.pointScale === 'string'
        ? series.pointScale
        : fallbackNames.pointScale;
    const pathScale =
      typeof series === 'object' && typeof series.pathScale === 'string' ? series.pathScale : fallbackNames.pathScale;

    return [
      ...scales,
      ...([pointScale, pathScale] as const).map((scaleName, index) => ({
        ...original,
        name: scaleName,
        rangeIndex: {
          step: step * 2,
          offset: offset + index * step,
        },
      })),
    ];
  },
  resolveGuideDefaults: context => {
    const guides = resolveChartGuideDefaults(context);
    if (
      context.source.plotExtension?.guides !== undefined ||
      getConnectedScatterColorMode(context.source.recipe.properties) !== 'mark' ||
      context.source.recipe.encodings.series === undefined
    )
      return guides;

    const symbolsGuides: Array<IRPlotGuide> = [];

    for (let index = 0; index < context.chartMarks.length - 1; index += 2) {
      const path = context.chartMarks[index];
      const point = context.chartMarks[index + 1];
      if (path.type !== PlotMark.Path || point.type !== PlotMark.Point) continue;
      const pointColor = point.encodings.color;
      if (pointColor === undefined || typeof pointColor === 'string') continue;

      const paint = point.properties?.fill;
      const linePaint = path.properties?.stroke;
      symbolsGuides.push({
        type: PlotGuide.Legend,
        channel: 'color',
        scale: pointColor.scale,
        symbols: [
          {
            kind: 'line',
            ...(linePaint !== undefined
              ? { paint: linePaint }
              : typeof path.encodings.stroke === 'object'
                ? { scale: path.encodings.stroke.scale }
                : {}),
          },
          { kind: 'point', ...(paint !== undefined ? { paint } : { scale: pointColor.scale }) },
        ],
      });
    }

    return guides.flatMap(guide => (guide.type === PlotGuide.Legend ? symbolsGuides : [guide]));
  },
});
