import type { ValueOf } from '@retikz/foundation';
import {
  createOpenStringSchema,
  JsonObjectSchema,
  NonNegativeNumberSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { createExcludedNameSchema } from '../_shared';
import { CornerRadiusSchema } from '../style/primitives';

/** Core 内置 shape 名称 */
export const BuiltinShape = {
  Rectangle: 'rectangle',
  Circle: 'circle',
  Ellipse: 'ellipse',
  Diamond: 'diamond',
  Polygon: 'polygon',
} as const;

/** Core 内置 shape 名联合 */
export type BuiltinShape = ValueOf<typeof BuiltinShape>;

const MAX_POLYGON_SIDES = 1024;

/** 内置或自定义节点形状名称 */
export const ShapeNameSchema = createOpenStringSchema(BuiltinShape).describe(
  'Built-in shape or custom name registered via CompileOptions.shapes. Built-in "polygon" defaults to 6 sides (hexagon) when sides is omitted (null or invalid values are rejected). Unknown names fail at compile time.',
);

/** 内置矩形节点形状参数（IR 输入，允许 `$radius.*` Token 引用） */
export const RectangleShapeParamsSchema = strictObject({
  cornerRadius: CornerRadiusSchema.optional().describe(
    'Corner radius in user units or theme radius token ($radius.none..full); 0 / omitted = sharp corners. Clamped per corner to the largest non-self-intersecting fillet.',
  ),
}).describe('Parameters for the built-in rectangle node shape.');

/** 内置矩形 Shape provider 使用的纯数值参数校验（圆角 Token 已在解析阶段物化） */
export const NumericRectangleShapeParamsSchema = strictObject({
  cornerRadius: NonNegativeNumberSchema.optional().describe(
    'Resolved corner radius in user units; 0 / omitted = sharp corners.',
  ),
}).describe('Numeric parameters for the built-in rectangle shape provider.');

/** 内置圆形节点形状预设参数（不接受额外参数） */
export const CircleShapeParamsSchema = strictObject({}).describe(
  'Built-in circle preset accepts no parameters; use ellipse with circumscribe for custom circumscription.',
);

/** 内置椭圆节点形状参数 */
export const EllipseShapeParamsSchema = strictObject({
  circumscribe: zodEnum(['proportional', 'equal'])
    .optional()
    .describe(
      'Circumscription policy from the inner content box: "proportional" (per-axis ×√2, ellipse) or "equal" (isotropic, circle: r = diagonal half-length). Default "proportional".',
    ),
}).describe('Parameters for the built-in ellipse node shape.');

/** 内置菱形节点形状预设参数（IR 输入，允许 `$radius.*` Token 引用） */
export const DiamondShapeParamsSchema = strictObject({
  aspectRatio: PositiveNumberSchema.optional().describe(
    'Width-to-height ratio for the diamond; omitted for regular 4-sided diamond geometry.',
  ),
  cornerRadius: CornerRadiusSchema.optional().describe(
    'Corner radius in user units or theme radius token ($radius.none..full); 0 / omitted = sharp corners. Clamped per corner to the largest non-self-intersecting fillet.',
  ),
}).describe('Parameters for the built-in diamond node shape preset.');

/** 内置正多边形节点形状参数（IR 输入，允许 `$radius.*` Token 引用） */
export const PolygonShapeParamsSchema = union([
  strictObject({
    sides: number()
      .int()
      .min(3)
      .max(MAX_POLYGON_SIDES)
      .default(6)
      .describe(
        `Number of sides of the regular polygon (3..${MAX_POLYGON_SIDES}); defaults to 6 (hexagon) when omitted. Null, empty, non-integer, or values < 3 are rejected.`,
      ),
    rotate: number()
      .optional()
      .describe('Shape self-rotation in degrees (vertex start direction); default 0. Composes with Node.rotate.'),
    cornerRadius: CornerRadiusSchema.optional().describe(
      'Corner radius in user units or theme radius token ($radius.none..full); 0 / omitted = sharp corners. Clamped per corner to the largest non-self-intersecting fillet.',
    ),
  }).describe('Regular polygon parameters.'),
  strictObject({
    sides: literal(4).describe('Aspect-ratio diamond requires exactly 4 sides.'),
    aspectRatio: PositiveNumberSchema.describe('Width-to-height ratio for a four-sided diamond.'),
    rotate: literal(0)
      .optional()
      .describe('Aspect-ratio diamonds only allow rotate: 0 (or omitted); use Node.rotate to rotate the node.'),
    cornerRadius: CornerRadiusSchema.optional().describe(
      'Corner radius in user units or theme radius token ($radius.none..full); 0 / omitted = sharp corners. Clamped per corner to the largest non-self-intersecting fillet.',
    ),
  }).describe('Four-sided aspect-ratio diamond parameters.'),
]).describe('Parameters for the built-in polygon node shape.');

/** 内置正多边形 Shape provider 使用的纯数值参数校验（圆角 Token 已在解析阶段物化） */
export const NumericPolygonShapeParamsSchema = union([
  strictObject({
    sides: number().int().min(3).max(MAX_POLYGON_SIDES).default(6),
    rotate: number().optional(),
    cornerRadius: NonNegativeNumberSchema.optional(),
  }),
  strictObject({
    sides: literal(4),
    aspectRatio: PositiveNumberSchema,
    rotate: literal(0).optional(),
    cornerRadius: NonNegativeNumberSchema.optional(),
  }),
]).describe('Numeric parameters for the built-in polygon shape provider.');

/** 内置矩形形状引用 */
export const RectangleShapeRefSchema = strictObject({
  type: literal(BuiltinShape.Rectangle),
  params: RectangleShapeParamsSchema.optional(),
}).describe('Built-in rectangle shape reference.');

/** 内置圆形形状预设引用 */
export const CircleShapeRefSchema = strictObject({
  type: literal(BuiltinShape.Circle),
  params: CircleShapeParamsSchema.optional(),
}).describe('Built-in circle preset reference.');

/** 内置椭圆形状引用 */
export const EllipseShapeRefSchema = strictObject({
  type: literal(BuiltinShape.Ellipse),
  params: EllipseShapeParamsSchema.optional(),
}).describe('Built-in ellipse shape reference.');

/** 内置菱形形状预设引用 */
export const DiamondShapeRefSchema = strictObject({
  type: literal(BuiltinShape.Diamond),
  params: DiamondShapeParamsSchema.optional(),
}).describe('Built-in diamond preset reference.');

/** 内置多边形形状引用 */
export const PolygonShapeRefSchema = strictObject({
  type: literal(BuiltinShape.Polygon),
  params: PolygonShapeParamsSchema.optional(),
}).describe('Built-in polygon shape reference.');

/** 自定义节点形状引用 */
export const CustomShapeRefSchema = strictObject({
  type: createExcludedNameSchema(
    Object.values(BuiltinShape),
    'Built-in shape type must match its built-in params schema.',
  ).describe('Custom shape name registered via CompileOptions.shapes.'),
  params: JsonObjectSchema.optional().describe('JSON parameters owned by the selected custom shape definition.'),
}).describe('Custom shape selected by its registered name.');

/** 带参数的节点形状引用 */
export const ShapeRefSchema = union([
  RectangleShapeRefSchema,
  CircleShapeRefSchema,
  EllipseShapeRefSchema,
  DiamondShapeRefSchema,
  PolygonShapeRefSchema,
  CustomShapeRefSchema,
]);

/** 节点形状名称或参数化引用 */
export const ShapeValueSchema = union([ShapeNameSchema, ShapeRefSchema]);

/** 内置矩形形状已校验的数值参数 */
export type RectangleShapeParams = ZodInfer<typeof NumericRectangleShapeParamsSchema>;

/** 内置椭圆形状已校验参数 */
export type EllipseShapeParams = ZodInfer<typeof EllipseShapeParamsSchema>;

/** 内置多边形形状已校验的数值参数 */
export type PolygonShapeParams = ZodInfer<typeof NumericPolygonShapeParamsSchema>;

/** shape 引用：type 名 + 可选强类型内置参数或自定义 JSON params */
export type IRShapeRef = ZodInput<typeof ShapeRefSchema>;

/** Core shape 值：裸 shape 名或结构化 shape 引用 */
export type IRShapeValue = ZodInput<typeof ShapeValueSchema>;
