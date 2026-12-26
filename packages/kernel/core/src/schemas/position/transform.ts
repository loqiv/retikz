import { literal, number, strictObject, discriminatedUnion } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ScopeSelfPointSchema } from '../scope/self-point';
import { AtPositionSchema, OffsetPositionSchema, PolarPositionSchema } from './position';
import { BetweenPositionSchema } from './target';

/** 笛卡尔平移变换 */
const TranslateSchema = strictObject({
  kind: literal('translate'),
  x: number(),
  y: number(),
}).describe('Cartesian offsets in user units; positive y points down.');

/** 极坐标平移变换 */
const PolarTranslateSchema = strictObject({
  kind: literal('polar-translate'),
  ...PolarPositionSchema.shape,
});

/** 相对方向平移变换 */
const AtTranslateSchema = strictObject({
  kind: literal('at-translate'),
  ...AtPositionSchema.shape,
});

/** 相对参考点偏移平移变换 */
const OffsetTranslateSchema = strictObject({
  kind: literal('offset-translate'),
  ...OffsetPositionSchema.shape,
  // 平移允许省略偏移量，此时直接移动到参考点
  offset: OffsetPositionSchema.shape.offset
    .optional()
    .describe('Offset in user units. Omit to translate to the reference itself.'),
});

/** 两点插值平移变换 */
const BetweenTranslateSchema = strictObject({
  kind: literal('between-translate'),
  ...BetweenPositionSchema.shape,
});

/** 旋转变换配置 */
const RotateSchema = strictObject({
  kind: literal('rotate'),
  degrees: number().describe('Degrees clockwise in screen coordinates.'),
  pivot: ScopeSelfPointSchema.optional().describe(
    'Pivot on the intrinsic Scope envelope or an explicit local point. Omitted fields use origin.',
  ),
});

/** 缩放变换配置 */
const ScaleSchema = strictObject({
  kind: literal('scale'),
  x: number(),
  y: number().optional().describe('Defaults to x for uniform scaling.'),
  pivot: ScopeSelfPointSchema.optional().describe(
    'Pivot on the intrinsic Scope envelope or an explicit local point. Omitted fields use origin.',
  ),
});

/** 平移、旋转与缩放局部变换 */
export const TransformSchema = discriminatedUnion('kind', [
  TranslateSchema,
  PolarTranslateSchema,
  AtTranslateSchema,
  OffsetTranslateSchema,
  BetweenTranslateSchema,
  RotateSchema,
  ScaleSchema,
]).describe('Reference-based translations resolve at compile time.');

/** IR 层 transform 类型——7 变体 discriminated union（5 translate + rotate + scale） */
export type IRTransform = ZodInfer<typeof TransformSchema>;

/** 笛卡尔 translate 子分支 */
export type IRTranslateTransform = Extract<IRTransform, { kind: 'translate' }>;

/** 极坐标 translate 子分支 */
export type IRPolarTranslateTransform = Extract<IRTransform, { kind: 'polar-translate' }>;

/** 相对方向 translate 子分支 */
export type IRAtTranslateTransform = Extract<IRTransform, { kind: 'at-translate' }>;

/** 偏移 translate 子分支 */
export type IROffsetTranslateTransform = Extract<IRTransform, { kind: 'offset-translate' }>;

/** 两端点比例 translate 子分支 */
export type IRBetweenTranslateTransform = Extract<IRTransform, { kind: 'between-translate' }>;
