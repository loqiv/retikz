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

/** 折线图的精确字段映射 schema */
export const LineChartEncodingsSchema = strictObject({
  x: createChartPositionEncodingSchema('x', 'Line'),
  y: createChartPositionEncodingSchema('y', 'Line'),
  order: union([NonBlankStringSchema, createChartDirectMappingSchema()]).optional(),
  series: union([
    NonBlankStringSchema,
    createChartDirectMappingSchema(createChartScaleBindingSchema(OrdinalScaleSchema)),
  ]).optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Line'))
  .describe('Line Chart exact field mapping plan');
