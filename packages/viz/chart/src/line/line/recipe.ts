import { BuiltinDataScale } from '@retikz/data';

import { ChartType } from '../../_chart';
import type { ChartRecipeDefinition, CanonicalChartFieldMapping } from '../../_chart/contract';
import { defineChartRecipe } from '../../_chart/contract';
import {
  chartRecipeId,
  chartResolutionOf,
  chartSpatialResolutionOf,
  resolveChartEncodingMappings,
  resolveChartGuideDefaults,
} from '../../_chart/resolve';
import { LineChartType } from '../constants';
import { lineMarkDefinition, resolveLineMarkGroup } from './mark';
import { LineChartSchema } from './schema';
import type { IRLineChart, IRLineChartProperties } from './schema';

const encodingSlots = ['x', 'y', 'order', 'series', 'row', 'column', 'facet'] as const;
const propertySlots = ['path', 'point'] as const;
const seriesScaleName = chartRecipeId(LineChartType.Line, 'scale.series');

/** 折线图的内建配方定义 */
export const lineChartDefinition: ChartRecipeDefinition<IRLineChart> = defineChartRecipe({
  family: ChartType.Line,
  chartType: LineChartType.Line,
  schema: LineChartSchema,
  encodingSlots,
  consumes: { encodings: encodingSlots, properties: propertySlots },
  marks: [
    {
      definition: lineMarkDefinition,
      inherit: { encodings: ['x', 'y', 'order', 'series'], properties: propertySlots },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(context, encodingSlots, [
      ...(['x', 'y'] as const).map(role => ({
        slot: role,
        scale: {
          family: 'position' as const,
          positionRole: role,
          recipeFallback: { name: chartRecipeId(LineChartType.Line, `scale.${role}`), type: BuiltinDataScale.Linear },
        },
      })),
      { slot: 'order' },
      {
        slot: 'series',
        scale: {
          family: 'channel',
          type: BuiltinDataScale.Ordinal,
          recipeFallback: { name: seriesScaleName, type: BuiltinDataScale.Ordinal },
        },
      },
    ]);
    const spatial = chartSpatialResolutionOf(LineChartType.Line, context.encodings);
    return spatial === undefined ? resolution : { ...resolution, spatial };
  },
  resolve: context =>
    chartResolutionOf(
      LineChartType.Line,
      [
        {
          kind: LineChartType.Line,
          plotMarks: resolveLineMarkGroup(context.encodings, context.properties as IRLineChartProperties),
        },
      ],
      !Object.hasOwn(context.encodings, 'series')
        ? {}
        : {
            scales: [{ type: BuiltinDataScale.Ordinal, name: seriesScaleName }],
            guides: [{ type: 'legend', channel: 'color' }],
          },
    ),
  resolveGuideDefaults: context => {
    const guides = resolveChartGuideDefaults(context);
    if (context.source.plotExtension?.guides !== undefined || !Object.hasOwn(context.encodings.encodings, 'series'))
      return guides;
    const series = context.encodings.encodings.series;
    const scale =
      typeof series === 'string' ? seriesScaleName : ((series as CanonicalChartFieldMapping).scale ?? seriesScaleName);
    const symbols = context.chartMarks.flatMap(mark =>
      mark.type === 'path'
        ? [
            {
              kind: 'line' as const,
              ...(mark.properties?.stroke === undefined ? { scale } : { paint: mark.properties.stroke }),
            },
          ]
        : [],
    );
    return guides.map(guide => (guide.type === 'legend' ? { ...guide, scale, symbols } : guide));
  },
});
