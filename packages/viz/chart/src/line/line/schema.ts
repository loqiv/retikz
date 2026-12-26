import { NonBlankStringSchema } from '@retikz/foundation';
import { PathPropertiesSchema, PointPropertiesSchema } from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, literal, strictObject, union } from 'zod';

import { ChartType } from '../../_chart';
import { createChartSourceSchema, ChartRecipeGuidesSchema } from '../../_chart/schemas';
import { LineChartType } from '../constants';
import { LineChartEncodingsSchema } from './encoding-schema';

/** 折线图观测点视觉属性 */
export const LinePointPropertiesSchema = PointPropertiesSchema.pick({
  size: true,
  shape: true,
  fill: true,
  stroke: true,
  strokeWidth: true,
  opacity: true,
}).describe('Line Point constant properties without zIndex');

/** 折线图路径视觉与连接属性 */
export const LinePathPropertiesSchema = PathPropertiesSchema.pick({
  curve: true,
  stroke: true,
  opacity: true,
  lineCap: true,
  lineJoin: true,
  dashPattern: true,
  dashOffset: true,
  shadow: true,
  blendMode: true,
  connectNulls: true,
})
  .extend({
    /**
     * 路径描边宽度
     * @default 2
     */
    strokeWidth: PathPropertiesSchema.shape.strokeWidth.unwrap().default(2).optional(),
  })
  .describe('Line open Path constant properties');

/** 折线图图元成员属性 */
const LineMarkPropertiesSchema = strictObject({
  /**
   * 观测点显示开关或常量外观；设为 `true` 或样式对象时显示观测点，`false` 时隐藏
   * @default false
   */
  point: union([boolean(), LinePointPropertiesSchema])
    .default(false)
    .optional()
    .describe('False hides points; true or a style object shows observed points; defaults to false'),
  /** 开放路径的常量外观与连接行为 */
  path: LinePathPropertiesSchema.optional(),
}).describe('Line member properties');

/** 折线图配方视觉属性 */
export const LineChartPropertiesSchema = LineMarkPropertiesSchema.describe('Line recipe properties');

/** 折线图图元字段覆盖配置 */
export const LineMarkEncodingsSchema = strictObject({
  /** 覆盖继承的 x 字段 */
  x: NonBlankStringSchema.optional(),
  /** 覆盖继承的 y 字段 */
  y: NonBlankStringSchema.optional(),
  /** 覆盖继承的排序字段 */
  order: NonBlankStringSchema.optional(),
}).describe('Line authored mark direct encodings');

/** 折线图作者侧图元配置 */
export const LineChartMarkSchema = strictObject({
  kind: literal(LineChartType.Line),
  override: boolean().optional(),
  encodings: LineMarkEncodingsSchema.optional(),
  properties: LineMarkPropertiesSchema.extend({
    point: LineMarkPropertiesSchema.shape.point
      .unwrap()
      .unwrap()
      .optional()
      .describe('Omitted inherits; false hides; true enables inherited styles; an object enables and overrides styles'),
    path: LinePathPropertiesSchema.extend({
      strokeWidth: LinePathPropertiesSchema.shape.strokeWidth.unwrap().unwrap().optional(),
    }).optional(),
  }).optional(),
}).describe('Line Chart mark payload');

/** 折线图配方配置 */
export const LineChartRecipeSchema = strictObject({
  chartType: literal(LineChartType.Line),
  encodings: LineChartEncodingsSchema,
  properties: LineChartPropertiesSchema.optional(),
  guides: ChartRecipeGuidesSchema.optional(),
  marks: array(LineChartMarkSchema).optional(),
}).describe('Line Chart recipe payload');

/** 折线图配置 */
export const LineChartSchema = createChartSourceSchema(ChartType.Line, LineChartRecipeSchema).describe(
  'Line Chart Source IR',
);

/** 折线图的精确输入 IR */
export type IRLineChart = ZodInfer<typeof LineChartSchema>;

/** Line recipe 字段映射 */
export type IRLineChartEncodings = ZodInfer<typeof LineChartEncodingsSchema>;

/** Line Point member 常量属性 */
export type IRLinePointProperties = ZodInfer<typeof LinePointPropertiesSchema>;

/** Line Path member 常量属性 */
export type IRLinePathProperties = ZodInfer<typeof LinePathPropertiesSchema>;

/** Line recipe 与 mark 共用的 member 属性 */
export type IRLineChartProperties = ZodInfer<typeof LineChartPropertiesSchema>;

/** 折线标记的作者侧 IR */
export type IRLineMark = ZodInfer<typeof LineChartMarkSchema>;
