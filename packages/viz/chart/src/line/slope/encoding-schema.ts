import { NonBlankStringSchema } from '@retikz/foundation';
import { OrdinalScaleSchema, PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject, union } from 'zod';

import {
  ChartPartitionEncodingSchema,
  ChartPositionScaleBindingSchema,
  createChartDirectMappingSchema,
  createChartScaleBindingSchema,
  hasValidChartFacet,
  hasMatchingEndpointScales,
} from '../../_chart/schemas';

/** 坡度图端点数值字段的直接映射及可选位置比例尺绑定 schema */
export const SlopeValueEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(ChartPositionScaleBindingSchema),
]);

/** 坡度图分类颜色字段的直接映射及可选序数比例尺绑定 schema */
export const SlopeColorEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(createChartScaleBindingSchema(OrdinalScaleSchema)),
]);

/** 坡度图的精确字段映射 schema */
export const SlopeChartEncodingsSchema = strictObject({
  entity: union([NonBlankStringSchema, createChartDirectMappingSchema()]),
  start: SlopeValueEncodingSchema,
  end: SlopeValueEncodingSchema,
  color: SlopeColorEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .superRefine((encodings, context) => {
    if (!hasValidChartFacet(encodings)) {
      context.addIssue({ code: 'custom', path: ['facet'], message: 'Slope facet options require row or column' });
    }
    if (!hasMatchingEndpointScales(encodings.start, encodings.end)) {
      context.addIssue({
        code: 'custom',
        path: ['end', 'scale'],
        message: 'Slope endpoints must share the same y scale',
      });
    }
  })
  .describe('Slope paired-row field encodings');
