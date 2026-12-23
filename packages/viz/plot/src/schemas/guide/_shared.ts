import { GraphicElementOpacitySchema, GraphicStrokeSchema, LabelVisualStyleSchema } from '@retikz/core';
import { FieldMeasurementType } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import {
  NonBlankStringSchema,
  NonNegativeIntegerSchema,
  PositiveIntegerSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, discriminatedUnion, enum as zodEnum, literal, number, strictObject, string, union } from 'zod';

/** 引导组件（Guide）类型常量 */
export const PlotGuide = {
  /** 坐标轴：包含轴线、刻度、刻度标签与可选对齐网格 */
  Axis: 'axis',
  /** 图例：将颜色、尺寸、透明度或形状等非位置比例尺可视化为色块、连续色带、分箱或分级符号 */
  Legend: 'legend',
} as const;

/** 引导组件类型取值 */
export type PlotGuide = ValueOf<typeof PlotGuide>;

/** 时间刻度间隔单位常量 */
export const GuideTickTimeUnit = {
  /** 毫秒 */
  Millisecond: 'millisecond',
  /** 秒 */
  Second: 'second',
  /** 分钟 */
  Minute: 'minute',
  /** 小时 */
  Hour: 'hour',
  /** 天 */
  Day: 'day',
  /** 周 */
  Week: 'week',
  /** 月 */
  Month: 'month',
  /** 季度 */
  Quarter: 'quarter',
  /** 年 */
  Year: 'year',
} as const;

/** 时间刻度间隔单位取值 */
export type GuideTickTimeUnit = ValueOf<typeof GuideTickTimeUnit>;

/** 校验复用 Core 路径描边与不透明度片段的辅助线样式 */
export const GuideLineStyleSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  ...GraphicElementOpacitySchema.shape,
}).describe('Shared guide line style fields composed from Core stroke and opacity fragments');

/** 校验复用 Core 标签视觉样式的辅助文字样式 */
export const GuideTextStyleSchema = strictObject({
  ...LabelVisualStyleSchema.shape,
  textColor: LabelVisualStyleSchema.shape.textColor.describe(
    'Guide text color or weight resolved from the Plot typography foreground; omit to inherit currentColor',
  ),
}).describe('Shared guide text style fields composed from Core label visual style');

/** 校验固定间隔的候选刻度来源，优先级低于显式值、高于数量提示 */
export const GuideTickIntervalSchema = discriminatedUnion('kind', [
  strictObject({
    kind: literal(FieldMeasurementType.Continuous).describe('Continuous numeric fixed-step tick interval'),
    step: PositiveNumberSchema.describe('Positive numeric step between candidate ticks'),
    anchor: number().optional().describe('Numeric alignment anchor; omit to align from the scale domain lower bound'),
  }),
  strictObject({
    kind: literal(FieldMeasurementType.Temporal).describe('UTC temporal fixed-step tick interval'),
    unit: zodEnum(GuideTickTimeUnit).describe('UTC time unit used by this interval'),
    step: PositiveIntegerSchema.optional().describe(
      'Positive integer number of units between candidate ticks; omit = 1',
    ),
    anchor: union([NonBlankStringSchema, number()])
      .optional()
      .describe('Epoch millisecond or ISO-like alignment anchor; omit to align from the scale domain lower bound'),
  }),
  strictObject({
    kind: literal(FieldMeasurementType.Categorical).describe('Categorical index fixed-step tick interval'),
    step: PositiveIntegerSchema.describe('Positive integer category stride'),
    offset: NonNegativeIntegerSchema.optional().describe('Zero-based category offset; omit = 0'),
  }),
]).describe('Fixed-interval candidate tick source. Priority is values > interval > count');

/**
 * 校验显式值、固定间隔或数量提示形式的刻度来源
 * @description 三者均可选且解析时仅生效一项，优先级从高到低为 `values` > `interval` > `count`，低优先级字段会被忽略
 */
export const GuideTickSourceSchema = strictObject({
  count: PositiveIntegerSchema.optional().describe(
    'Target number of guide ticks; ignored when values or interval are provided',
  ),
  values: array(union([string(), number()]))
    .min(1)
    .optional()
    .describe('Explicit guide tick values. Continuous scales accept numbers; time scales also accept ISO-like strings'),
  interval: GuideTickIntervalSchema.optional().describe(
    'Fixed-interval candidate tick source. Used when values are omitted and before falling back to count',
  ),
}).describe('Shared guide tick source: explicit values, fixed interval, or count hint');

/** 校验刻度标签的显示格式 */
export const GuideTickLabelFormatSchema = strictObject({
  format: NonBlankStringSchema.optional().describe(
    'd3-format specifier for numeric ticks or UTC d3-time-format specifier for time ticks',
  ),
}).describe('Shared guide tick label formatting options');

/** 引导组件的共享辅助线样式配置 */
export type IRPlotGuideLineStyle = ZodInfer<typeof GuideLineStyleSchema>;

/** 引导组件的共享辅助文字样式配置 */
export type IRPlotGuideTextStyle = ZodInfer<typeof GuideTextStyleSchema>;

/** 引导组件的刻度来源配置 */
export type IRPlotGuideTickSource = ZodInfer<typeof GuideTickSourceSchema>;

/** 引导组件的刻度标签格式配置 */
export type IRPlotGuideTickLabelFormat = ZodInfer<typeof GuideTickLabelFormatSchema>;
