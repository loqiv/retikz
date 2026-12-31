import { BuiltinDataScale } from '@retikz/data';
import type { IRPlotGuide } from '@retikz/plot';
import { PlotGuide } from '@retikz/plot';

import { ChartType } from '../../_chart';
import { defineChartRecipe } from '../../_chart/contract';
import type { ChartRecipeDefinition, ChartRecipeResolveContext } from '../../_chart/contract';
import {
  chartRecipeId,
  chartResolutionOf,
  chartSlotsOf,
  chartSpatialResolutionOf,
  resolveChartGuideDefaults,
  resolveChartEncodingMappings,
} from '../../_chart/resolve';
import { pointPositionSlotDescriptorsOf, resolvePointScaleDefaults } from '../_shared';
import { PointChartType } from '../constants';
import { regressionMarkDefinition, resolveRegressionMarkGroup } from './mark';
import type { IRRegressionChart } from './schema';
import { RegressionChartSchema } from './schema';

/** Regression exact schema、调度与消费检查共用的 encoding 顺序 */
const regressionChartEncodingSlots = ['x', 'y', 'series', 'row', 'column', 'facet'] as const;

const regressionMarkPropertySlots = ['method', 'sampleCount', 'extent', 'point', 'trend', 'extraMethods'] as const;

const regressionPropertySlots = [...regressionMarkPropertySlots, 'domainPadding', 'autoPadding'] as const;

const seriesScaleName = chartRecipeId(PointChartType.Regression, 'scale.series');

const regressionSlotDescriptors = [
  ...pointPositionSlotDescriptorsOf(PointChartType.Regression),
  {
    slot: 'series',
    scale: {
      family: 'channel',
      type: BuiltinDataScale.Ordinal,
      recipeFallback: { name: seriesScaleName, type: BuiltinDataScale.Ordinal },
    },
  },
] as const;

/** Regression Chart 的内建 semantic recipe Definition */
export const regressionChartDefinition: ChartRecipeDefinition<IRRegressionChart> = defineChartRecipe({
  family: ChartType.Point,
  chartType: PointChartType.Regression,
  encodingSlots: regressionChartEncodingSlots,
  schema: RegressionChartSchema,
  consumes: {
    encodings: regressionChartEncodingSlots,
    properties: regressionPropertySlots,
  },
  marks: [
    {
      definition: regressionMarkDefinition,
      inherit: { encodings: ['x', 'y', 'series'], properties: [...regressionMarkPropertySlots, 'autoPadding'] },
    },
  ],
  resolveEncodings: context => {
    const resolution = resolveChartEncodingMappings(context, regressionChartEncodingSlots, regressionSlotDescriptors);
    const spatial = chartSpatialResolutionOf(PointChartType.Regression, context.encodings);

    return spatial === undefined ? resolution : { ...resolution, spatial };
  },
  resolve: (context: ChartRecipeResolveContext) => {
    const slots = chartSlotsOf(context);
    const hasSeries = Object.hasOwn(slots.encodings, 'series');
    const guides: Array<IRPlotGuide> = hasSeries ? [{ type: PlotGuide.Legend, channel: 'stroke' }] : [];

    return chartResolutionOf(
      PointChartType.Regression,
      [
        {
          kind: PointChartType.Regression,
          plotMarks: resolveRegressionMarkGroup(slots.encodings, slots.properties, {
            showPoints: true,
            ...(context.palette === undefined ? {} : { palette: context.palette }),
          }),
        },
      ],
      {
        scales: hasSeries ? [{ type: BuiltinDataScale.Ordinal, name: seriesScaleName }] : [],
        guides,
      },
    );
  },
  resolveScaleDefaults: resolvePointScaleDefaults,
  resolveGuideDefaults: resolveChartGuideDefaults,
});
