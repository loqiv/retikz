import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { PaintValueSchema } from './paint';
import type { IRPaintValue } from './paint';
import { CssColorSchema, OpacitySchema } from './primitives';
import {
  ContextualColorSchema,
  GraphicEffectsSchema,
  GraphicOpacityValueSchema,
  PathLineCap,
  PathLineCapSchema,
  PathLineJoin,
  PathLineJoinSchema,
  StrokeDashOffsetSchema,
  StrokeDashPatternSchema,
  StrokeWidthSchema,
} from './stroke';
import type { IRContextualColor, IRStrokeWidth, StrokeDashPattern } from './stroke';

export {
  ContextualColorSchema,
  GraphicEffectsSchema,
  GraphicOpacityValueSchema,
  PaintValueSchema,
  PathLineCap,
  PathLineCapSchema,
  PathLineJoin,
  PathLineJoinSchema,
  StrokeDashOffsetSchema,
  StrokeDashPatternSchema,
  StrokeWidthSchema,
};
export type { IRContextualColor, IRPaintValue, IRStrokeWidth, StrokeDashPattern };

/** 路径端点线帽与拐角连接样式 */
const StrokeCapJoinSchema = strictObject({
  lineCap: PathLineCapSchema.optional().describe(
    'Stroke endpoint shape. Omitted fields use butt; round adds a half-disc cap and square extends past the endpoint.',
  ),
  lineJoin: PathLineJoinSchema.optional().describe(
    'Stroke corner shape. Omitted fields use miter; round rounds the join and bevel cuts the corner flat.',
  ),
});

/** 图形主色配置 */
export const GraphicColorSchema = strictObject({
  color: CssColorSchema.optional().describe(
    'Master color anchor for [0, 1] numeric tint weights and unset fallback colors (e.g. path stroke, arrows, marks, and labels); does not override fields already set by defaults.',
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
  strokeWidth: StrokeWidthSchema.optional().describe('Stroke width in user units or $stroke.thin|normal|thick token.'),
  dashPattern: StrokeDashPatternSchema.optional().describe(
    'Stroke dash pattern lengths in user units. Omitted fields mean solid line.',
  ),
  dashOffset: StrokeDashOffsetSchema.optional().describe('Stroke dash offset in user units.'),
  stroke: PaintValueSchema.optional().describe('Stroke paint for primary geometry: contextual color or IRPaint.'),
});

/** 图形不透明度配置 */
export const GraphicOpacitySchema = strictObject({
  opacity: GraphicOpacityValueSchema.optional(),
}).describe('Graphic opacity: scalar overall value or independent overall, fill and stroke factors.');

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

/** 主体几何的主色、填充、描边、透明度与视觉效果 */
export type IRGraphicStyle = ZodInfer<typeof GraphicStyleSchema>;
