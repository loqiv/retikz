import { BuiltinDataScale } from '@retikz/data';
import type { IRPlotGuide, IRPlotOrdinalScale, IRPlotScaleOperation } from '@retikz/plot';
import { OrdinalScaleSchema, PlotGuide, PlotMark } from '@retikz/plot';

import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type { ChartRecipeDefinition, ChartRecipeResolveContext } from '../../_chart/contract';
import type { ChartEncodingFieldConsumer } from '../../_chart/resolve';
import {
  chartRecipeId,
  chartResolutionOf,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import { pointPositionFieldConsumersOf, resolvePointScaleDefaults } from '../_shared';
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

const consumers: ReadonlyArray<ChartEncodingFieldConsumer<(typeof connectedScatterChartEncodingSlots)[number]>> = [
  ...pointPositionFieldConsumersOf(PointChartType.ConnectedScatter),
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
    const resolution = resolveChartEncodingMappings(context, connectedScatterChartEncodingSlots, consumers);
    const spatial = chartSpatialResolutionOf(PointChartType.ConnectedScatter, context.encodings);
    return spatial === undefined ? resolution : { ...resolution, spatial };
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
          plotMarks: resolveConnectedScatterMarkGroup(slots.encodings, slots.properties),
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

    const series = context.encodings.encodings.series;
    const name =
      typeof series === 'string' ? seriesScaleName : ((series as { scale?: string }).scale ?? seriesScaleName);
    const original = scales.find(scale => scale.name === name);
    if (original === undefined || !isOrdinalScale(original)) {
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolvePlotInvalid,
        message: 'Connected Scatter mark colors require an ordinal series scale',
      });
    }

    const step = original.rangeIndex?.step ?? DEFAULT_RANGE_INDEX.step;
    const offset = original.rangeIndex?.offset ?? DEFAULT_RANGE_INDEX.offset;

    for (const role of ['point', 'path']) {
      if (scales.some(scale => scale.name === `${name}.${role}`)) {
        throw new RetikzChartError({
          code: RetikzChartErrorCode.ResolvePlotInvalid,
          message: `Connected Scatter generated scale name is occupied: ${name}.${role}`,
        });
      }
    }

    return [
      ...scales,
      ...(['point', 'path'] as const).map((role, index) => ({
        ...original,
        name: `${name}.${role}`,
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
