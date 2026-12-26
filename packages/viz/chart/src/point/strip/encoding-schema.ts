import { NonBlankStringSchema } from '@retikz/foundation';
import { PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  chartFacetError,
  ChartPartitionEncodingSchema,
  ChartPositionScaleBindingSchema,
  createChartDirectMappingSchema,
  hasValidChartFacet,
} from '../../_chart/schemas';
import { PointColorScaleBindingSchema, PointOpacityScaleBindingSchema, PointSizeScaleBindingSchema } from '../_shared';

/** 条带图位置通道比例尺绑定 */
export const StripPositionScaleBindingSchema = ChartPositionScaleBindingSchema.describe('Strip position scale binding');

/** 条带图颜色通道比例尺绑定 */
export const StripColorScaleBindingSchema = PointColorScaleBindingSchema.describe('Strip color scale binding');

/** 条带图水平位置直接字段映射 */
export const StripXEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(StripPositionScaleBindingSchema),
]).describe('Strip x direct field mapping; defaults to a discrete "point" scale unless overridden');

/** 条带图垂直位置直接字段映射 */
export const StripYEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(StripPositionScaleBindingSchema),
]).describe('Strip y direct field mapping; defaults to a continuous "linear" scale unless overridden');

/** 条带图颜色通道直接字段映射 */
export const StripColorEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(StripColorScaleBindingSchema),
]).describe('Strip color direct field mapping');

/** 条带图尺寸通道直接字段映射 */
export const StripSizeEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(PointSizeScaleBindingSchema),
]).describe('Strip size direct field mapping');

/** 条带图透明度通道直接字段映射 */
export const StripOpacityEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(PointOpacityScaleBindingSchema),
]).describe('Strip opacity direct field mapping');

/** 条带图形状通道直接字段映射 */
export const StripShapeEncodingSchema = union([NonBlankStringSchema, createChartDirectMappingSchema()]).describe(
  'Strip shape direct field mapping',
);

/** 条带图字段编码映射 */
export const StripChartEncodingsSchema = strictObject({
  x: StripXEncodingSchema,
  y: StripYEncodingSchema,
  color: StripColorEncodingSchema.optional(),
  size: StripSizeEncodingSchema.optional(),
  opacity: StripOpacityEncodingSchema.optional(),
  shape: StripShapeEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Strip'))
  .describe('Strip Chart exact direct field mapping plan');

/** 条带图位置轴比例尺绑定 */
export type IRStripPositionScaleBinding = ZodInfer<typeof StripPositionScaleBindingSchema>;

/** 条带图颜色比例尺绑定 */
export type IRStripColorScaleBinding = ZodInfer<typeof StripColorScaleBindingSchema>;

/** 条带图水平位置字段编码 */
export type IRStripXEncoding = ZodInfer<typeof StripXEncodingSchema>;

/** 条带图垂直位置字段编码 */
export type IRStripYEncoding = ZodInfer<typeof StripYEncodingSchema>;

/** 条带图颜色字段编码 */
export type IRStripColorEncoding = ZodInfer<typeof StripColorEncodingSchema>;

/** 条带图尺寸字段编码 */
export type IRStripSizeEncoding = ZodInfer<typeof StripSizeEncodingSchema>;

/** 条带图透明度字段编码 */
export type IRStripOpacityEncoding = ZodInfer<typeof StripOpacityEncodingSchema>;

/** 条带图形状字段编码 */
export type IRStripShapeEncoding = ZodInfer<typeof StripShapeEncodingSchema>;
