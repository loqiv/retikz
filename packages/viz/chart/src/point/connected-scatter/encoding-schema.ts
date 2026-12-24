import { NonBlankStringSchema } from '@retikz/foundation';
import { OrdinalScaleSchema, PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject, union } from 'zod';

import {
  ChartPartitionEncodingSchema,
  chartFacetError,
  createChartDirectMappingSchema,
  createChartPositionEncodingSchema,
  createChartScaleBindingSchema,
  hasValidChartFacet,
} from '../../_chart/schemas';

/** 连接散点图的精确编码计划 */
export const ConnectedScatterChartEncodingsSchema = strictObject({
  x: createChartPositionEncodingSchema('x', 'Connected Scatter'),
  y: createChartPositionEncodingSchema('y', 'Connected Scatter'),
  order: union([NonBlankStringSchema, createChartDirectMappingSchema()]),
  series: union([
    NonBlankStringSchema,
    createChartDirectMappingSchema(createChartScaleBindingSchema(OrdinalScaleSchema)),
  ]).optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Connected Scatter'))
  .describe('Connected Scatter Chart exact field mapping plan');
