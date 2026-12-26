import { PositionSchema, TargetSchema } from '@retikz/core';
import { NonNegativeNumberSchema } from '@retikz/foundation';
import { literal, strictObject, union } from 'zod';
import type { input as ZodInput } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import {
  StandardShapeType,
  ShapePathSchema,
  ShapeAnglesSchema,
  ShapeClosedSchema,
  ShapeBoxAdjustmentSchema,
  ShapeBoxSchema,
  refineShapeBox,
  refineShapeAngles,
  ShapeRadiusAxesSchema,
} from '../_shared';

const properties = {
  ...ShapePathSchema.shape,
  /** 所属标准图形命名空间，固定为 `'standard'` */
  namespace: literal(STANDARD_NAMESPACE).describe('Composite namespace for Standard drawing capabilities.'),
  /** 复合图形类型标记，固定为 `'ellipse'` */
  type: literal(StandardShapeType.Ellipse).describe('Composite type for the ellipse shape.'),
  ...ShapeAnglesSchema.shape,
  /** 局部椭圆弧的闭合策略；仅在提供角度字段时允许指定，提供角度但省略本字段时按 `'chord'` 闭合 */
  closed: ShapeClosedSchema.optional().describe('Closure of a partial outline: open, chord, or sector.'),
};

/** 椭圆与椭圆弧图形配置 */
export const EllipseSchema = union([
  strictObject({
    ...properties,
    /** 椭圆中心目标，支持坐标点或命名锚点引用 */
    center: TargetSchema.describe('Ellipse center target.'),
    /** 椭圆水平与垂直半轴长度（用户单位） */
    radius: ShapeRadiusAxesSchema.describe('Ellipse horizontal and vertical radii in user units.'),
  }),
  strictObject({
    ...properties,
    /** 椭圆中心目标，支持坐标点或命名锚点引用 */
    center: TargetSchema.describe('Ellipse center target.'),
    /** 椭圆水平直径（用户单位），非负数 */
    diameterX: NonNegativeNumberSchema.describe('Horizontal ellipse diameter.'),
    /** 椭圆垂直直径（用户单位），非负数 */
    diameterY: NonNegativeNumberSchema.describe('Vertical ellipse diameter.'),
  }),
  strictObject({
    ...properties,
    ...ShapeBoxAdjustmentSchema.shape,
    /** 边界矩形的第一个角点坐标 */
    corner1: PositionSchema.describe('First corner of the authored bounding rectangle.'),
    /** 边界矩形的对角点坐标 */
    corner2: PositionSchema.describe('Opposite corner of the authored bounding rectangle.'),
  }).superRefine(refineShapeBox),
  strictObject({
    ...properties,
    ...ShapeBoxAdjustmentSchema.shape,
    /** 用于拟合椭圆的轴对齐边界盒 */
    box: ShapeBoxSchema,
  }).superRefine(refineShapeBox),
])
  .superRefine(refineShapeAngles)
  .describe(
    'Ellipse with one geometry source. Use box for a sized rectangle; use corner1 and corner2 for two supplied opposite points.',
  );

/** 椭圆的持久化 IR 类型，涵盖中心半轴、中心双轴直径、对角点与边界盒四种互斥几何分支 */
export type IREllipse = ZodInput<typeof EllipseSchema>;
