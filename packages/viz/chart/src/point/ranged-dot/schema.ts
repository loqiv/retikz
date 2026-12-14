import { CssColorSchema, PaintSchema, ShapeNameSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { PointAutoPaddingSchema, PathPropertiesSchema, PointPropertiesSchema } from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, literal, strictObject, union } from 'zod';

import { ChartType } from '../../_chart/constants';
import { ChartRecipeGuidesSchema, createChartSourceSchema } from '../../_chart/schemas';
import { PointPositionDomainPaddingSchema } from '../_shared';
import { PointChartType } from '../constants';
import { RangedDotChartEncodingsSchema } from './encoding-schema';

/** Ranged Dot endpoint 允许的常量 Point 表现 */
export const RangedDotPointPropertiesSchema = PointPropertiesSchema.pick({
  color: true,
  size: true,
  strokeWidth: true,
  opacity: true,
  rotate: true,
})
  .extend({
    shape: ShapeNameSchema.optional(),
    fill: union([CssColorSchema, PaintSchema]).optional(),
    stroke: union([CssColorSchema, PaintSchema]).optional(),
    minimumSize: NonNegativeNumberSchema.optional(),
  })
  .describe('Ranged Dot endpoint constant Point appearance');

/** Ranged Dot connector 允许的常量 Path 表现 */
export const RangedDotRangePropertiesSchema = PathPropertiesSchema.pick({
  strokeWidth: true,
  opacity: true,
  lineCap: true,
  lineJoin: true,
  dashPattern: true,
  shadow: true,
  blendMode: true,
})
  .extend({
    stroke: union([CssColorSchema, PaintSchema]).optional(),
  })
  .describe('Ranged Dot connector constant Path appearance');

/** 范围点标记的作者侧成员属性 */
const RangedDotMarkPropertiesSchema = strictObject({
  autoPadding: PointAutoPaddingSchema.optional(),
  point: RangedDotPointPropertiesSchema.optional(),
  startPoint: RangedDotPointPropertiesSchema.optional(),
  endPoint: RangedDotPointPropertiesSchema.optional(),
  range: RangedDotRangePropertiesSchema.optional(),
}).describe('Ranged Dot member appearance properties');

/** 范围点配方的属性 */
export const RangedDotChartPropertiesSchema = RangedDotMarkPropertiesSchema.extend({
  autoPadding: PointAutoPaddingSchema.optional(),
  domainPadding: PointPositionDomainPaddingSchema.optional(),
}).describe('Ranged Dot recipe properties');

/** Ranged Dot authored mark 允许覆盖的直接字段 */
export const RangedDotMarkEncodingsSchema = strictObject({
  category: NonBlankStringSchema.optional(),
  start: NonBlankStringSchema.optional(),
  end: NonBlankStringSchema.optional(),
}).describe('Ranged Dot authored mark direct field overrides');

/** 范围点标记的作者侧载荷 */
export const RangedDotChartMarkSchema = strictObject({
  kind: literal(PointChartType.RangedDot),
  override: boolean().optional(),
  encodings: RangedDotMarkEncodingsSchema.optional(),
  properties: RangedDotMarkPropertiesSchema.optional(),
}).describe('Ranged Dot Chart mark payload');

/** 范围点配方的封装结构 */
export const RangedDotChartRecipeSchema = strictObject({
  chartType: literal(PointChartType.RangedDot),
  encodings: RangedDotChartEncodingsSchema,
  properties: RangedDotChartPropertiesSchema.optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(RangedDotChartMarkSchema).optional(),
}).describe('Ranged Dot Chart recipe payload');

/** 校验范围点图精确输入结构的 schema */
export const RangedDotChartSchema = createChartSourceSchema(ChartType.Point, RangedDotChartRecipeSchema).describe(
  'Ranged Dot Chart Source IR',
);

/** 范围点图的精确输入 IR */
export type IRRangedDotChart = ZodInfer<typeof RangedDotChartSchema>;

/** 范围点配方的 IR */
export type IRRangedDotChartRecipe = ZodInfer<typeof RangedDotChartRecipeSchema>;

/** Ranged Dot recipe 字段映射 */
export type IRRangedDotChartEncodings = ZodInfer<typeof RangedDotChartEncodingsSchema>;

/** 范围点图配方的视觉与留白属性 IR */
export type IRRangedDotChartProperties = ZodInfer<typeof RangedDotChartPropertiesSchema>;

/** Ranged Dot endpoint 常量属性 */
export type IRRangedDotPointProperties = ZodInfer<typeof RangedDotPointPropertiesSchema>;

/** Ranged Dot connector 常量属性 */
export type IRRangedDotRangeProperties = ZodInfer<typeof RangedDotRangePropertiesSchema>;

/** 范围点标记的作者侧 IR */
export type IRRangedDotMark = ZodInfer<typeof RangedDotChartMarkSchema>;
