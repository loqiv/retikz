import type { infer as ZodInfer } from 'zod';
import { array, literal, strictObject } from 'zod';

import { ChartType } from '../../_chart';
import { ChartRecipeGuidesSchema, createChartSourceSchema } from '../../_chart/schemas';
import {
  createPointChartMarkSchema,
  PointMarkEncodingSchema,
  PointPositionDomainPaddingSchema,
  ChartPointPropertiesSchema,
} from '../_shared';
import { PointChartType } from '../constants';
import { ScatterChartEncodingsSchema } from './encoding-schema';

/** 散点图配方视觉属性 */
export const ScatterChartPropertiesSchema = ChartPointPropertiesSchema.extend({
  domainPadding: PointPositionDomainPaddingSchema.optional(),
}).describe('Scatter Chart constant properties');

/** 散点图作者侧图元配置 */
export const ScatterChartMarkSchema = createPointChartMarkSchema(
  PointChartType.Scatter,
  PointMarkEncodingSchema,
  ChartPointPropertiesSchema,
).describe('Scatter Chart mark payload');

/** 散点图配方配置 */
export const ScatterChartRecipeSchema = strictObject({
  chartType: literal(PointChartType.Scatter).describe('Globally unique Scatter recipe key'),
  encodings: ScatterChartEncodingsSchema,
  properties: ScatterChartPropertiesSchema.optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(ScatterChartMarkSchema).optional(),
}).describe('Scatter Chart recipe payload');

/** 散点图配置 */
export const ScatterChartSchema = createChartSourceSchema(ChartType.Point, ScatterChartRecipeSchema).describe(
  'Scatter Chart Source IR',
);

/** 散点图完整 Source IR 类型 */
export type IRScatterChart = ZodInfer<typeof ScatterChartSchema>;

/** 散点图 recipe 契约类型 */
export type IRScatterChartRecipe = ZodInfer<typeof ScatterChartRecipeSchema>;

/** 散点图字段编码映射类型 */
export type IRScatterChartEncodings = ZodInfer<typeof ScatterChartEncodingsSchema>;

/** 散点图视觉属性配置类型 */
export type IRScatterChartProperties = ZodInfer<typeof ScatterChartPropertiesSchema>;
