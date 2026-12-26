import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { array, number, enum as zodEnum, strictObject, union, lazy } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import { ShadowPreset, DropShadowSchema, BlendMode } from './effects';
import type { IRPaint } from './paint';
import { PaintSchema } from './paint';
import { CssColorSchema, OpacitySchema } from './primitives';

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

/** 描边线条宽度 */
export const StrokeWidthSchema = NonNegativeNumberSchema.describe('Stroke width in user units.');

/** 路径端点线帽与拐角连接样式 */
const StrokeCapJoinSchema = strictObject({
  lineCap: PathLineCapSchema.optional().describe(
    'Stroke endpoint shape. Omitted fields use butt; round adds a half-disc cap and square extends past the endpoint.',
  ),
  lineJoin: PathLineJoinSchema.optional().describe(
    'Stroke corner shape. Omitted fields use miter; round rounds the join and bevel cuts the corner flat.',
  ),
});

/** CSS 颜色或主色派生权重 */
export const ContextualColorSchema = union([CssColorSchema, NormalizedFractionSchema]).describe(
  'Contextual color: an exact CSS color string or a normalized weight derived from the effective master color.',
);

/** 上下文颜色或结构化绘制资源 */
export const PaintValueSchema: ZodType<IRPaintValue, IRPaintValue> = union([
  ContextualColorSchema,
  lazy(() => PaintSchema),
]);

/** 图形主色配置 */
export const GraphicColorSchema = strictObject({
  color: CssColorSchema.optional().describe(
    'Master color for primary geometry. Stroke, fill, labels, and arrows may inherit it unless individually overridden.',
  ),
});

/** 图形整体不透明度配置 */
export const GraphicElementOpacitySchema = strictObject({
  opacity: OpacitySchema.optional().describe('Whole-element opacity applied to primary geometry.'),
});

/** 图形填充绘制配置 */
export const GraphicFillSchema = strictObject({
  fill: PaintValueSchema.optional().describe('Fill paint for primary geometry: contextual color or IRPaint.'),
});

/** 图形描边样式配置 */
export const GraphicStrokeSchema = strictObject({
  ...StrokeCapJoinSchema.shape,
  strokeWidth: StrokeWidthSchema.optional().describe('Stroke width in user units.'),
  dashPattern: StrokeDashPatternSchema.optional().describe(
    'Stroke dash pattern lengths in user units. Omitted fields mean solid line.',
  ),
  dashOffset: StrokeDashOffsetSchema.optional().describe('Stroke dash offset in user units.'),
  stroke: PaintValueSchema.optional().describe('Stroke paint for primary geometry: contextual color or IRPaint.'),
});

/** 整体或分通道图形不透明度 */
export const GraphicOpacityValueSchema = union([
  OpacitySchema,
  strictObject({
    overall: OpacitySchema.optional().describe('Overall opacity, multiplied by fill and stroke opacity.'),
    fill: OpacitySchema.optional().describe('Fill opacity factor, independent of the overall factor.'),
    stroke: OpacitySchema.optional().describe('Stroke opacity factor, independent of the overall factor.'),
  }),
]).describe('A scalar overall opacity or sparse overall, fill and stroke factors; omitted factors inherit.');

/** 图形不透明度配置 */
export const GraphicOpacitySchema = strictObject({
  opacity: GraphicOpacityValueSchema.optional(),
}).describe('Graphic opacity: scalar overall value or independent overall, fill and stroke factors.');

/** 图形投影与混合模式配置 */
export const GraphicEffectsSchema = strictObject({
  shadow: union([zodEnum(ShadowPreset), DropShadowSchema])
    .optional()
    .describe('Drop shadow on the primary geometry.'),
  blendMode: zodEnum(BlendMode)
    .optional()
    .describe(
      'How the emitted primary geometry blends with content already drawn beneath it. Omitted / `normal` means ordinary source-over.',
    ),
});

/** 图形通用视觉样式配置 */
export const GraphicStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  ...GraphicFillSchema.shape,
  ...GraphicStrokeSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicEffectsSchema.shape,
});

/** 级联继承的图形样式配置 */
export const CascadingGraphicStyleSchema = GraphicStyleSchema.describe(
  'Cascading graphic style fields shared by node and path-like elements.',
);

/** 精确 CSS 颜色或从有效主色派生的归一化权重 */
export type IRContextualColor = ZodInfer<typeof ContextualColorSchema>;

/** 用于填充或描边的上下文颜色或结构化绘制资源 */
export type IRPaintValue = ZodInfer<typeof ContextualColorSchema> | IRPaint;

/** 主体几何的主色、填充、描边、透明度与视觉效果 */
export type IRGraphicStyle = ZodInfer<typeof GraphicStyleSchema>;

/** 描边 dash / gap 长度序列 */
export type StrokeDashPattern = ZodInfer<typeof StrokeDashPatternSchema>;
