import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { enum as zodEnum, number, union } from 'zod';
import type { ZodType } from 'zod';

import type { CssColorValue, RadiusTokenRef, SpacingTokenRef } from '../../shared';
import { ColorTokenRefSchema, PlainCssColorSchema, RadiusTokenRefSchema, SpacingTokenRefSchema } from './tokens';

/** 路径填充规则关键字 */
export const PathFillRule = {
  /** 非零环绕规则：子路径方向决定嵌套区域是否抵消 */
  NonZero: 'nonzero',
  /** 奇偶规则：每次穿过边界都会切换填充状态，适合孔洞和环形区域 */
  EvenOdd: 'evenodd',
} as const;

/** 路径填充规则关键字类型 */
export type PathFillRule = ValueOf<typeof PathFillRule>;

/** 静态 CSS 颜色字符串或颜色 Token 引用（普通字面量分支置首，零错误分配热路径且保留单分支自愈诊断解包） */
export const CssColorSchema: ZodType<CssColorValue, CssColorValue> = union([
  PlainCssColorSchema,
  ColorTokenRefSchema,
]).describe('CSS color string or theme color token reference ($color.* / $palette.<name>.<index>).');

/** 归一化不透明度值 */
export const OpacitySchema = NormalizedFractionSchema.describe('Opacity.');

/** 路径填充规则关键字 */
export const PathFillRuleSchema = zodEnum(PathFillRule);

/** 非负圆角数值或圆角 Token 引用 */
export const CornerRadiusSchema: ZodType<IRCornerRadius, IRCornerRadius> = union([
  NonNegativeNumberSchema,
  RadiusTokenRefSchema,
]).describe('Corner radius in user units or theme radius token ($radius.none..full).');

/** 非负间距数值或间距 Token 引用 */
export const SpacingScalarSchema: ZodType<IRSpacingScalar, IRSpacingScalar> = union([
  NonNegativeNumberSchema,
  SpacingTokenRefSchema,
]).describe('Spacing in user units or theme spacing token ($spacing.xs..xl).');

/** 相对定位默认距离（有限数值，负值表示反方向偏移，或 `$spacing.*` Token 引用） */
export const PositionDistanceSchema: ZodType<IRPositionDistance, IRPositionDistance> = union([
  number(),
  SpacingTokenRefSchema,
]).describe(
  'Default center-to-center distance for directional positioning in user units (finite number; negative reverses direction) or theme spacing token ($spacing.xs..xl).',
);

/** 圆角数值或 `$radius.*` Token 引用 */
export type IRCornerRadius = number | RadiusTokenRef;

/** 间距数值或 `$spacing.*` Token 引用 */
export type IRSpacingScalar = number | SpacingTokenRef;

/** 相对定位默认距离数值或 `$spacing.*` Token 引用 */
export type IRPositionDistance = number | SpacingTokenRef;
