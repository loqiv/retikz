import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type { ChartRecipeDefinition, ChartRecipeResolveContext } from '../../_chart/contract';
import {
  chartResolutionOf,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import {
  pointSlotDescriptorsOf,
  pointPropertySlots,
  resolvePointMark,
  resolvePointScaleDefaults,
  buildSizeGuide,
} from '../_shared';
import { PointChartType } from '../constants';
import { scatterMarkDefinition } from './mark';
import type { IRScatterChart } from './schema';
import { ScatterChartSchema } from './schema';

/** Scatter 精确 schema、调度与消费检查共用的 encoding 顺序 */
const scatterChartEncodingSlots = ['x', 'y', 'color', 'size', 'opacity', 'shape', 'row', 'column', 'facet'] as const;

const scatterPropertySlots = [...pointPropertySlots, 'domainPadding'] as const;

/** Scatter Chart 的内建 semantic recipe Definition */
export const scatterChartDefinition: ChartRecipeDefinition<IRScatterChart> = defineChartRecipe({
  family: ChartType.Point,
  chartType: PointChartType.Scatter,
  encodingSlots: scatterChartEncodingSlots,
  schema: ScatterChartSchema,
  consumes: {
    encodings: scatterChartEncodingSlots,
    properties: scatterPropertySlots,
  },
  marks: [
    {
      definition: scatterMarkDefinition,
      inherit: {
        encodings: ['x', 'y', 'color', 'size', 'opacity', 'shape'],
        properties: ['autoPadding', 'color', 'size', 'opacity', 'shape'],
      },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(
      context,
      scatterChartEncodingSlots,
      pointSlotDescriptorsOf(PointChartType.Scatter),
    );
    const spatial = chartSpatialResolutionOf(PointChartType.Scatter, context.encodings);

    return spatial === undefined ? resolution : { ...resolution, spatial };
  },
  resolve: (context: ChartRecipeResolveContext) => {
    const slots = chartSlotsOf(context);
    const mark = resolvePointMark(slots.encodings, slots.properties);
    const sizeGuide = buildSizeGuide(slots.encodings);

    return chartResolutionOf(PointChartType.Scatter, [{ kind: PointChartType.Scatter, plotMarks: [mark] }], {
      guides: sizeGuide === undefined ? [] : [sizeGuide],
    });
  },
  resolveScaleDefaults: resolvePointScaleDefaults,
  resolveGuideDefaults: resolveChartGuideDefaults,
});
