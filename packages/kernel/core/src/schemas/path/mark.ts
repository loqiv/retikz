import {
  createOpenStringSchema,
  NormalizedFractionSchema,
  PositiveNumberSchema,
  NonNegativeNumberSchema,
  JsonObjectSchema,
} from '@retikz/foundation';
import type { OpenString, ValueOf } from '@retikz/foundation';
import { strictObject, literal, union, number } from 'zod';
import type { infer as ZodInfer } from 'zod';

import {
  GraphicEffectsSchema,
  GraphicOpacitySchema,
  GraphicStrokeSchema,
  ContextualColorSchema,
  PaintValueSchema,
} from '../style/graphic';
import { PathFillRuleSchema } from '../style/primitives';
import { PathPositionGeometrySchema, PathPositionModeSchema } from './position';

/** 内置箭头形状名称 */
export const BuiltinArrowShape = {
  Normal: 'normal',
  Open: 'open',
  Stealth: 'stealth',
  OpenStealth: 'openStealth',
  Circle: 'circle',
  OpenCircle: 'openCircle',
} as const;

/** 内置箭头形状名称 */
export type BuiltinArrowShape = ValueOf<typeof BuiltinArrowShape>;

/** 箭头默认形状 */
export const DEFAULT_ARROW_SHAPE = BuiltinArrowShape.Stealth;

/** 内置普通标记形状名称 */
export const BuiltinMarkShape = {
  Times: 'times',
  Plus: 'plus',
  Check: 'check',
  Star: 'star',
} as const;

/** 内置普通标记形状名称 */
export type BuiltinMarkShape = ValueOf<typeof BuiltinMarkShape>;

/** 路径标记形状名称，支持内置标记/箭头名称和已注册的自定义名称 */
export type MarkShape = OpenString<BuiltinMarkShape | BuiltinArrowShape>;

/** 内置或自定义路径标记形状名称 */
export const MarkShapeSchema = createOpenStringSchema({ ...BuiltinMarkShape, ...BuiltinArrowShape }).describe(
  "Mark shape provider name: a Core built-in mark or arrow shape, or a custom name registered via CompileOptions.marks / CompileOptions.arrows. Defaults to 'stealth'.",
);

/** 标记形状、尺寸与视觉样式 */
export const MarkStyleSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  ...GraphicEffectsSchema.shape,
  ...GraphicOpacitySchema.shape,
  fillRule: PathFillRuleSchema.optional(),
  shape: MarkShapeSchema.optional(),
  scale: PositiveNumberSchema.optional().describe('Scales both length and width; defaults to 1.'),
  length: NonNegativeNumberSchema.optional().describe(
    'Length along the path, in multiples of the host path stroke width. Nominal length = length × scale × path strokeWidth. Defaults to the shape definition value, or 8.',
  ),
  width: NonNegativeNumberSchema.optional().describe(
    'Width across the path, in multiples of the host path stroke width. Nominal width = width × scale × path strokeWidth. Defaults to the shape definition value, or 8.',
  ),
  color: ContextualColorSchema.optional().describe(
    'Mark master color when the path has no effective color. The effective path color overrides this field; explicit mark stroke and fill take precedence. Without either master color, marks inherit the path stroke.',
  ),
  fill: PaintValueSchema.optional().describe('Explicit mark fill. A number derives from the effective mark color.'),
  params: JsonObjectSchema.optional().describe('JSON parameters passed to the shape definition.'),
});

/** 沿路径放置的标记配置 */
export const PathMarkPlacementSchema = MarkStyleSchema.extend({
  positionMode: PathPositionModeSchema.default('length')
    .optional()
    .describe('Normalized position interpretation. Defaults to length.'),
  positionGeometry: PathPositionGeometrySchema.optional().describe(
    'Geometry before or after corner rounding. Defaults to original for step and rounded for length.',
  ),
  position: NormalizedFractionSchema.describe(
    'Position before arrow shortening and label interruptions, using positionMode and positionGeometry.',
  ),
  rotate: union([literal('auto'), number()])
    .optional()
    .describe('Tangent orientation by default, or a fixed angle in degrees.'),
});

/** 标记的形状、尺寸与视觉样式配置 */
export type IRMarkStyle = ZodInfer<typeof MarkStyleSchema>;

/** 沿路径放置的标记，包含比例位置、朝向与视觉样式 */
export type IRPathMark = ZodInfer<typeof PathMarkPlacementSchema>;
