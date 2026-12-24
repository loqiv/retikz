import { PlotFacetOptionsSchema } from '@retikz/plot';
import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  ChartPositionScaleBindingSchema,
  ChartPartitionEncodingSchema,
  createChartPositionEncodingSchema,
  chartFacetError,
  hasValidChartFacet,
} from '../../_chart/schemas';
import {
  PointColorEncodingSchema,
  PointColorScaleBindingSchema,
  PointOpacityEncodingSchema,
  PointShapeEncodingSchema,
  PointSizeEncodingSchema,
} from '../_shared';

/** 散点图位置通道比例尺绑定 */
export const ScatterPositionScaleBindingSchema = ChartPositionScaleBindingSchema.describe(
  'Scatter position scale binding',
);

/** 散点图颜色通道比例尺绑定 */
export const ScatterColorScaleBindingSchema = PointColorScaleBindingSchema.describe('Scatter color scale binding');

/** 散点图水平位置字段映射 */
export const ScatterXEncodingSchema = createChartPositionEncodingSchema('x', 'Scatter');

/** 散点图垂直位置字段映射 */
export const ScatterYEncodingSchema = createChartPositionEncodingSchema('y', 'Scatter');

/** 散点图颜色通道字段映射 */
export const ScatterColorEncodingSchema = PointColorEncodingSchema.describe('Scatter color field mapping');

/** 散点图尺寸通道字段映射 */
export const ScatterSizeEncodingSchema = PointSizeEncodingSchema.describe('Scatter size field mapping');

/** 散点图透明度通道字段映射 */
export const ScatterOpacityEncodingSchema = PointOpacityEncodingSchema.describe('Scatter opacity field mapping');

/** 散点图形状通道字段映射 */
export const ScatterShapeEncodingSchema = PointShapeEncodingSchema.describe('Scatter shape field mapping');

/** 散点图字段编码映射 */
export const ScatterChartEncodingsSchema = strictObject({
  x: ScatterXEncodingSchema,
  y: ScatterYEncodingSchema,
  color: ScatterColorEncodingSchema.optional(),
  size: ScatterSizeEncodingSchema.optional(),
  opacity: ScatterOpacityEncodingSchema.optional(),
  shape: ScatterShapeEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Scatter'))
  .describe('Scatter Chart exact field mapping plan');

/** 散点图位置轴比例尺绑定 */
export type IRScatterPositionScaleBinding = ZodInfer<typeof ScatterPositionScaleBindingSchema>;

/** 散点图颜色比例尺绑定 */
export type IRScatterColorScaleBinding = ZodInfer<typeof ScatterColorScaleBindingSchema>;

/** 散点图水平位置字段编码 */
export type IRScatterXEncoding = ZodInfer<typeof ScatterXEncodingSchema>;

/** 散点图垂直位置字段编码 */
export type IRScatterYEncoding = ZodInfer<typeof ScatterYEncodingSchema>;

/** 散点图颜色字段编码 */
export type IRScatterColorEncoding = ZodInfer<typeof ScatterColorEncodingSchema>;

/** 散点图尺寸字段编码 */
export type IRScatterSizeEncoding = ZodInfer<typeof ScatterSizeEncodingSchema>;

/** 散点图透明度字段编码 */
export type IRScatterOpacityEncoding = ZodInfer<typeof ScatterOpacityEncodingSchema>;

/** 散点图形状字段编码 */
export type IRScatterShapeEncoding = ZodInfer<typeof ScatterShapeEncodingSchema>;
