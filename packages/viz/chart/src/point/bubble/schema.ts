import { PointAutoPaddingSchema } from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { array, literal, strictObject } from 'zod';

import { ChartType } from '../../_chart';
import { ChartRecipeGuidesSchema, createChartSourceSchema } from '../../_chart/schemas';
import {
  createPointChartMarkSchema,
  PointMarkEncodingWithoutSizeSchema,
  PointPositionDomainPaddingSchema,
  ChartPointPropertiesWithoutSizeSchema,
} from '../_shared';
import { PointChartType } from '../constants';
import { BubbleChartEncodingsSchema } from './encoding-schema';

/** 气泡图配方的常量属性 schema（不含常量 `size`，`autoPadding` 默认为 `'point-aware'`） */
export const BubbleChartPropertiesSchema = ChartPointPropertiesWithoutSizeSchema.extend({
  autoPadding: PointAutoPaddingSchema.default('point-aware')
    .optional()
    .describe('Automatic padding strategy; Bubble defaults to point-aware because glyph radii vary'),
  domainPadding: PointPositionDomainPaddingSchema.optional(),
}).describe('Bubble Chart constant properties without size');

/** 气泡图作者侧图元载荷 schema */
export const BubbleChartMarkSchema = createPointChartMarkSchema(
  PointChartType.Bubble,
  PointMarkEncodingWithoutSizeSchema,
  ChartPointPropertiesWithoutSizeSchema,
).describe('Bubble Chart mark payload');

/** 气泡图配方载荷 schema */
export const BubbleChartRecipeSchema = strictObject({
  chartType: literal(PointChartType.Bubble).describe('Globally unique Bubble recipe key'),
  encodings: BubbleChartEncodingsSchema,
  properties: BubbleChartPropertiesSchema.prefault({}).optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(BubbleChartMarkSchema).optional(),
}).describe('Bubble Chart recipe payload');

/** 气泡图完整 Source IR 的精确校验 schema */
export const BubbleChartSchema = createChartSourceSchema(ChartType.Point, BubbleChartRecipeSchema).describe(
  'Bubble Chart Source IR',
);

/** 气泡图完整 Source IR 类型 */
export type IRBubbleChart = ZodInfer<typeof BubbleChartSchema>;

/** 气泡图 recipe 契约类型 */
export type IRBubbleChartRecipe = ZodInfer<typeof BubbleChartRecipeSchema>;

/** 气泡图字段编码映射类型 */
export type IRBubbleChartEncodings = ZodInfer<typeof BubbleChartEncodingsSchema>;

/** 气泡图视觉属性配置类型 */
export type IRBubbleChartProperties = ZodInfer<typeof BubbleChartPropertiesSchema>;
