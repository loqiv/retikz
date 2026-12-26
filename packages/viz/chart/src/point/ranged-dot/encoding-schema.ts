import { PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  ChartPartitionEncodingSchema,
  createChartPositionEncodingSchema,
  chartFacetError,
  hasValidChartFacet,
  hasMatchingEndpointScales,
} from '../../_chart/schemas';
import { PointColorEncodingSchema } from '../_shared';

/** 范围点图分类轴字段映射 */
export const RangedDotCategoryEncodingSchema = createChartPositionEncodingSchema('y', 'Ranged Dot');

/** 范围点图起点数值字段映射 */
export const RangedDotStartEncodingSchema = createChartPositionEncodingSchema('x', 'Ranged Dot');

/** 范围点图终点数值字段映射 */
export const RangedDotEndEncodingSchema = createChartPositionEncodingSchema('x', 'Ranged Dot');

/** 范围点图共享颜色字段映射 */
export const RangedDotColorEncodingSchema = PointColorEncodingSchema.describe('Ranged Dot shared color field mapping');

/** 范围点图字段编码映射 */
export const RangedDotChartEncodingsSchema = strictObject({
  category: RangedDotCategoryEncodingSchema,
  start: RangedDotStartEncodingSchema,
  end: RangedDotEndEncodingSchema,
  color: RangedDotColorEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .superRefine((encodings, context) => {
    if (!hasValidChartFacet(encodings)) context.addIssue({ code: 'custom', ...chartFacetError('Ranged Dot') });
    if (!hasMatchingEndpointScales(encodings.start, encodings.end)) {
      context.addIssue({
        code: 'custom',
        path: ['end', 'scale'],
        message: 'Ranged Dot start and end must use the same x scale',
      });
    }
  })
  .describe('Ranged Dot Chart exact field mapping plan');

/** Ranged Dot category 字段映射 */
export type IRRangedDotCategoryEncoding = ZodInfer<typeof RangedDotCategoryEncodingSchema>;

/** Ranged Dot start 字段映射 */
export type IRRangedDotStartEncoding = ZodInfer<typeof RangedDotStartEncodingSchema>;

/** Ranged Dot end 字段映射 */
export type IRRangedDotEndEncoding = ZodInfer<typeof RangedDotEndEncodingSchema>;

/** Ranged Dot 共享颜色字段映射 */
export type IRRangedDotColorEncoding = ZodInfer<typeof RangedDotColorEncodingSchema>;
