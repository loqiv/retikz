import { NonBlankStringSchema } from '@retikz/foundation';
import { OrdinalScaleSchema, PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  ChartPartitionEncodingSchema,
  createChartPositionEncodingSchema,
  chartFacetError,
  hasValidChartFacet,
  createChartDirectMappingSchema,
  createChartScaleBindingSchema,
} from '../../_chart/schemas';

/** 回归图系列通道序数比例尺绑定 */
export const RegressionSeriesScaleBindingSchema = createChartScaleBindingSchema(OrdinalScaleSchema).describe(
  'Regression series ordinal scale binding',
);

/** 回归图水平位置字段映射 */
export const RegressionXEncodingSchema = createChartPositionEncodingSchema('x', 'Regression');

/** 回归图垂直位置字段映射 */
export const RegressionYEncodingSchema = createChartPositionEncodingSchema('y', 'Regression');

/** 回归图系列字段映射 */
export const RegressionSeriesEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(RegressionSeriesScaleBindingSchema),
]).describe('Regression recipe-only direct series field mapping');

/** 回归图字段编码映射 */
export const RegressionChartEncodingsSchema = strictObject({
  x: RegressionXEncodingSchema,
  y: RegressionYEncodingSchema,
  series: RegressionSeriesEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Regression'))
  .describe('Regression Chart exact field mapping plan');

/** Regression series ordinal scale 绑定 */
export type IRRegressionSeriesScaleBinding = ZodInfer<typeof RegressionSeriesScaleBindingSchema>;

/** Regression x 字段映射 */
export type IRRegressionXEncoding = ZodInfer<typeof RegressionXEncodingSchema>;

/** Regression y 字段映射 */
export type IRRegressionYEncoding = ZodInfer<typeof RegressionYEncodingSchema>;

/** Regression recipe-only series 字段映射 */
export type IRRegressionSeriesEncoding = ZodInfer<typeof RegressionSeriesEncodingSchema>;
