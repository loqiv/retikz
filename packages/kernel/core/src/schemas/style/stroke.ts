import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { array, enum as zodEnum, number, strictObject, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import type { CssColorValue, StrokeTokenRef } from '../../shared';
import { BlendMode, ShadowValueSchema } from './effects';
import { CssColorSchema, OpacitySchema } from './primitives';
import { StrokeTokenRefSchema } from './tokens';

/** 路径端点线帽关键字 */
export const PathLineCap = {
  /** 平切端点：描边精确停在路径端点，不向外延伸 */
  Butt: 'butt',
  /** 圆形端点：在线段端点额外绘制半圆，视觉上更柔和 */
  Round: 'round',
  /** 方形端点：在线段端点外延伸半个线宽，形成方头 */
  Square: 'square',
} as const;

/** 路径端点线帽关键字类型 */
export type PathLineCap = ValueOf<typeof PathLineCap>;

/** 路径拐角连接关键字 */
export const PathLineJoin = {
  /** 尖角连接：两段描边外边缘延长相交，适合保留锐利转角 */
  Miter: 'miter',
  /** 圆角连接：用圆弧连接两段描边，适合柔和转角 */
  Round: 'round',
  /** 斜切连接：削平尖角，避免锐角处产生过长尖峰 */
  Bevel: 'bevel',
} as const;

/** 路径拐角连接关键字类型 */
export type PathLineJoin = ValueOf<typeof PathLineJoin>;

/** 描边虚线长度序列 */
export const StrokeDashPatternSchema = array(NonNegativeNumberSchema)
  .min(1)
  .describe('Stroke dash pattern lengths in user units.');

/** 描边虚线相位偏移 */
export const StrokeDashOffsetSchema = number().describe('Stroke dash offset in user units.');

/** 路径端点线帽样式 */
export const PathLineCapSchema = zodEnum(PathLineCap);

/** 路径拐角连接样式 */
export const PathLineJoinSchema = zodEnum(PathLineJoin);

/** 描边线条宽度（数值或 `$stroke.*` Token 引用） */
export const StrokeWidthSchema: ZodType<IRStrokeWidth, IRStrokeWidth> = union([
  NonNegativeNumberSchema,
  StrokeTokenRefSchema,
]).describe('Stroke width in user units or theme stroke token ($stroke.thin|normal|thick).');

/** CSS 颜色、颜色 Token 引用或主色派生权重 */
export const ContextualColorSchema: ZodType<IRContextualColor, IRContextualColor> = union([
  CssColorSchema,
  NormalizedFractionSchema,
]).describe(
  'Contextual color: a CSS color string, theme color token ($color.* / $palette.*), or a normalized [0, 1] weight derived from the effective master color.',
);

/** 整体或分通道图形不透明度 */
export const GraphicOpacityValueSchema = union([
  OpacitySchema,
  strictObject({
    overall: OpacitySchema.optional().describe('Overall opacity, multiplied by fill and stroke opacity.'),
    fill: OpacitySchema.optional().describe('Fill opacity factor, independent of the overall factor.'),
    stroke: OpacitySchema.optional().describe('Stroke opacity factor, independent of the overall factor.'),
  }),
]).describe('A scalar overall opacity or sparse overall, fill and stroke factors; omitted factors inherit.');

/** 精确 CSS 颜色、颜色 Token 引用或从有效主色派生的归一化权重 */
export type IRContextualColor = CssColorValue | number;

/** 描边线宽数值或 `$stroke.*` Token 引用 */
export type IRStrokeWidth = number | StrokeTokenRef;

/** 图形投影与混合模式配置 */
export const GraphicEffectsSchema = strictObject({
  shadow: ShadowValueSchema.optional(),
  blendMode: zodEnum(BlendMode)
    .optional()
    .describe(
      'How the emitted primary geometry blends with content already drawn beneath it. Omitted / `normal` means ordinary source-over.',
    ),
});

/** 描边 dash / gap 长度序列 */
export type StrokeDashPattern = ZodInfer<typeof StrokeDashPatternSchema>;
