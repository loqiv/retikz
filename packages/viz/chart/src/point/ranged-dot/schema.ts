import { NonBlankStringSchema } from '@retikz/foundation';
import { PointAutoPaddingSchema, PointPropertiesSchema, StrokeLinkPropertiesSchema } from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, literal, strictObject } from 'zod';

import { ChartType } from '../../_chart';
import { ChartRecipeGuidesSchema, createChartSourceSchema } from '../../_chart/schemas';
import { PointPositionDomainPaddingSchema } from '../_shared';
import { PointChartType } from '../constants';
import { RangedDotChartEncodingsSchema } from './encoding-schema';

/** 范围点图端点视觉属性 */
export const RangedDotPointPropertiesSchema = PointPropertiesSchema.pick({
  color: true,
  size: true,
  shape: true,
  fill: true,
  stroke: true,
  strokeWidth: true,
  opacity: true,
  rotate: true,
  minimumSize: true,
}).describe('Ranged Dot endpoint constant Point appearance');

/** 范围点图连接线段视觉属性 */
export const RangedDotRangePropertiesSchema = StrokeLinkPropertiesSchema.pick({
  stroke: true,
  strokeWidth: true,
  opacity: true,
  lineCap: true,
  lineJoin: true,
  dashPattern: true,
  dashOffset: true,
  shadow: true,
  blendMode: true,
}).describe('Ranged Dot connector constant Link appearance');

/** 范围点图图元成员属性 */
const RangedDotMarkPropertiesSchema = strictObject({
  autoPadding: PointAutoPaddingSchema.optional(),
  point: RangedDotPointPropertiesSchema.optional(),
  startPoint: RangedDotPointPropertiesSchema.optional(),
  endPoint: RangedDotPointPropertiesSchema.optional(),
  range: RangedDotRangePropertiesSchema.optional(),
}).describe('Ranged Dot member appearance properties');

/** 范围点图配方视觉属性 */
export const RangedDotChartPropertiesSchema = RangedDotMarkPropertiesSchema.extend({
  domainPadding: PointPositionDomainPaddingSchema.optional(),
}).describe('Ranged Dot recipe properties');

/** 范围点图图元字段覆盖配置 */
export const RangedDotMarkEncodingsSchema = strictObject({
  category: NonBlankStringSchema.optional(),
  start: NonBlankStringSchema.optional(),
  end: NonBlankStringSchema.optional(),
}).describe('Ranged Dot authored mark direct field overrides');

/** 范围点图作者侧图元配置 */
export const RangedDotChartMarkSchema = strictObject({
  kind: literal(PointChartType.RangedDot),
  override: boolean().optional(),
  encodings: RangedDotMarkEncodingsSchema.optional(),
  properties: RangedDotMarkPropertiesSchema.optional(),
}).describe('Ranged Dot Chart mark payload');

/** 范围点图配方配置 */
export const RangedDotChartRecipeSchema = strictObject({
  chartType: literal(PointChartType.RangedDot),
  encodings: RangedDotChartEncodingsSchema,
  properties: RangedDotChartPropertiesSchema.optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(RangedDotChartMarkSchema).optional(),
}).describe('Ranged Dot Chart recipe payload');

/** 范围点图配置 */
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
