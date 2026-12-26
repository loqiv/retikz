import { PositionSchema, TargetSchema, PathLabelSchema } from '@retikz/core';
import { NonNegativeNumberSchema, PositiveNumberSchema } from '@retikz/foundation';
import { literal, strictObject, union } from 'zod';
import type { input as ZodInput } from 'zod';

import { STANDARD_NAMESPACE } from '../../_shared';
import {
  StandardShapeType,
  ShapePathSchema,
  ShapeAnglesSchema,
  hasRequiredShapeAngles,
  refineRequiredShapeAngles,
  ShapeRadiusAxesSchema,
} from '../_shared';
import type { RequiredShapeAngles } from '../_shared';

const PositiveRadiusAxesSchema = strictObject({
  /** 水平方向正半轴长度 */
  x: PositiveNumberSchema,
  /** 垂直方向正半轴长度 */
  y: PositiveNumberSchema,
});

const properties = {
  ...ShapePathSchema.shape,
  /** 所属标准图形命名空间，固定为 `'standard'` */
  namespace: literal(STANDARD_NAMESPACE).describe('Composite namespace for Standard drawing capabilities.'),
  /** 复合图形类型标记，固定为 `'sector'` */
  type: literal(StandardShapeType.Sector).describe('Composite type for the sector shape.'),
  ...ShapeAnglesSchema.shape,
  /** 附着在外弧或扇形步骤上的可选标注配置 */
  label: PathLabelSchema.optional(),
};

/** 实心与环形扇区图形配置 */
export const SectorSchema = union([
  strictObject({
    ...properties,
    /** 实心圆扇形的中心目标，支持坐标点或命名锚点引用 */
    center: TargetSchema.describe('Sector center target.'),
    /** 圆形扇区外半径（用户单位），非负数 */
    radius: NonNegativeNumberSchema.describe('Circular sector radius in user units.'),
    /** 实心圆扇形分支的可选零内半径 */
    innerRadius: literal(0).optional().describe('Zero inner radius for the filled-sector branch.'),
  }),
  strictObject({
    ...properties,
    /** 实心椭圆扇形的中心目标，支持坐标点或命名锚点引用 */
    center: TargetSchema.describe('Sector center target.'),
    /** 椭圆扇区水平与垂直外半轴（用户单位） */
    radius: ShapeRadiusAxesSchema.describe('Elliptical sector horizontal and vertical radii in user units.'),
    /** 实心椭圆扇形分支的可选零内半轴 `{ x: 0, y: 0 }` */
    innerRadius: strictObject({ x: literal(0), y: literal(0) })
      .optional()
      .describe('Zero inner radii for the filled elliptical-sector branch.'),
  }),
  strictObject({
    ...properties,
    /** 环形圆扇区的字面笛卡尔中心坐标，用于计算内外弧端点 */
    center: PositionSchema.describe('Sector center coordinates; literal Cartesian required for annular sectors.'),
    /** 圆形扇区外半径（用户单位），正数 */
    radius: PositiveNumberSchema.describe('Circular sector outer radius in user units.'),
    /** 圆形扇区内半径（用户单位），正数且不得超过外半径 `radius` */
    innerRadius: PositiveNumberSchema.describe('Positive inner radius; cannot exceed the outer radius.'),
  }).refine(input => input.innerRadius <= input.radius, {
    path: ['innerRadius'],
    error: 'Inner radius cannot exceed outer radius.',
  }),
  strictObject({
    ...properties,
    /** 环形椭圆扇区的字面笛卡尔中心坐标，用于计算内外弧端点 */
    center: PositionSchema.describe('Sector center coordinates; literal Cartesian required for annular sectors.'),
    /** 椭圆扇区水平与垂直外半轴（用户单位），均为正数 */
    radius: PositiveRadiusAxesSchema.describe('Elliptical sector horizontal and vertical outer radii in user units.'),
    /** 椭圆扇区内半轴（用户单位），两轴均为正数且分别不超过对应外半轴 */
    innerRadius: PositiveRadiusAxesSchema.describe('Positive inner radii; cannot exceed the outer radii.'),
  }).refine(input => input.innerRadius.x <= input.radius.x && input.innerRadius.y <= input.radius.y, {
    path: ['innerRadius'],
    error: 'Inner radii cannot exceed outer radii.',
  }),
])
  .superRefine(refineRequiredShapeAngles)
  .refine(hasRequiredShapeAngles, { path: ['startAngle'], message: 'Supply exactly two angle fields.' })
  .describe('Semantic filled or annular sector; lowered to a Core Stroke Path.');

/** 实心扇形或环形扇区的持久化 IR 类型，要求在起始角、终止角与扫角中恰好指定两项 */
export type IRSector = ZodInput<typeof SectorSchema> & RequiredShapeAngles;
