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

/** 气泡图位置通道比例尺绑定 */
export const BubblePositionScaleBindingSchema = ChartPositionScaleBindingSchema.describe(
  'Bubble position scale binding',
);

/** 气泡图颜色通道比例尺绑定 */
export const BubbleColorScaleBindingSchema = PointColorScaleBindingSchema.describe('Bubble color scale binding');

/** 气泡图水平位置字段映射 */
export const BubbleXEncodingSchema = createChartPositionEncodingSchema('x', 'Bubble');

/** 气泡图垂直位置字段映射 */
export const BubbleYEncodingSchema = createChartPositionEncodingSchema('y', 'Bubble');

/** 气泡图颜色通道字段映射 */
export const BubbleColorEncodingSchema = PointColorEncodingSchema.describe('Bubble color field mapping');

/** 气泡图尺寸通道字段映射 */
export const BubbleSizeEncodingSchema = PointSizeEncodingSchema.describe('Bubble size field mapping');

/** 气泡图透明度通道字段映射 */
export const BubbleOpacityEncodingSchema = PointOpacityEncodingSchema.describe('Bubble opacity field mapping');

/** 气泡图形状通道字段映射 */
export const BubbleShapeEncodingSchema = PointShapeEncodingSchema.describe('Bubble shape field mapping');

/** 气泡图字段编码映射 */
export const BubbleChartEncodingsSchema = strictObject({
  x: BubbleXEncodingSchema,
  y: BubbleYEncodingSchema,
  size: BubbleSizeEncodingSchema,
  color: BubbleColorEncodingSchema.optional(),
  opacity: BubbleOpacityEncodingSchema.optional(),
  shape: BubbleShapeEncodingSchema.optional(),
  row: ChartPartitionEncodingSchema.optional(),
  column: ChartPartitionEncodingSchema.optional(),
  facet: PlotFacetOptionsSchema.optional(),
})
  .refine(hasValidChartFacet, chartFacetError('Bubble'))
  .describe('Bubble Chart exact field mapping plan');

/** 气泡图位置轴比例尺绑定 */
export type IRBubblePositionScaleBinding = ZodInfer<typeof BubblePositionScaleBindingSchema>;

/** 气泡图颜色比例尺绑定 */
export type IRBubbleColorScaleBinding = ZodInfer<typeof BubbleColorScaleBindingSchema>;

/** 气泡图水平位置字段编码 */
export type IRBubbleXEncoding = ZodInfer<typeof BubbleXEncodingSchema>;

/** 气泡图垂直位置字段编码 */
export type IRBubbleYEncoding = ZodInfer<typeof BubbleYEncodingSchema>;

/** 气泡图颜色字段编码 */
export type IRBubbleColorEncoding = ZodInfer<typeof BubbleColorEncodingSchema>;

/** 气泡图尺寸字段编码 */
export type IRBubbleSizeEncoding = ZodInfer<typeof BubbleSizeEncodingSchema>;

/** 气泡图透明度字段编码 */
export type IRBubbleOpacityEncoding = ZodInfer<typeof BubbleOpacityEncodingSchema>;

/** 气泡图形状字段编码 */
export type IRBubbleShapeEncoding = ZodInfer<typeof BubbleShapeEncodingSchema>;
