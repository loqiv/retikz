import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import { enum as zodEnum } from 'zod';

/** 路径填充规则关键字 */
export const PathFillRule = {
  /** 非零环绕规则：子路径方向决定嵌套区域是否抵消 */
  NonZero: 'nonzero',
  /** 奇偶规则：每次穿过边界都会切换填充状态，适合孔洞和环形区域 */
  EvenOdd: 'evenodd',
} as const;

/** 路径填充规则关键字类型 */
export type PathFillRule = ValueOf<typeof PathFillRule>;

/** 非空 CSS 颜色字符串 */
export const CssColorSchema = NonBlankStringSchema.describe('CSS color.');

/** 归一化不透明度值 */
export const OpacitySchema = NormalizedFractionSchema.describe('Opacity.');

/** 路径填充规则关键字 */
export const PathFillRuleSchema = zodEnum(PathFillRule);
