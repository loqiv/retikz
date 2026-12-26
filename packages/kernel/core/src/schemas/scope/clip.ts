import type { ValueOf } from '@retikz/foundation';
import { NonNegativeNumberSchema, NonBlankStringSchema, JsonObjectSchema } from '@retikz/foundation';
import { enum as zodEnum, strictObject, literal, number, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { PathFillRule } from '../style';

/** 裁切路径填充规则 */
export const ClipFillRule = {
  /** 非零环绕数规则 */
  NonZero: PathFillRule.NonZero,
  /** 奇偶填充规则 */
  EvenOdd: PathFillRule.EvenOdd,
} as const;

/** 裁切路径填充规则取值 */
export type ClipFillRule = ValueOf<typeof ClipFillRule>;

/** 裁剪路径填充规则 */
export const ClipFillRuleSchema = zodEnum(ClipFillRule).describe('Path clip fill rule.');

/** 作用域矩形裁剪区域配置 */
export const RectClipSchema = strictObject({
  kind: literal('rect'),
  params: strictObject({
    x: number().describe('Rect left-top x in scope-local coords.'),
    y: number().describe('Rect left-top y in scope-local coords.'),
    width: NonNegativeNumberSchema.describe('Rect width in user units; zero produces an empty clip region.'),
    height: NonNegativeNumberSchema.describe('Rect height in user units; zero produces an empty clip region.'),
  }).describe('Rectangle in scope-local coordinates.'),
});

/** 自定义裁剪区域配置 */
const CustomClipSchema = strictObject({
  kind: NonBlankStringSchema.describe('Custom clip discriminator registered through CompileOptions.clips.'),
  params: JsonObjectSchema.describe('JSON parameters owned by the selected clip definition.'),
})
  .refine(value => value.kind !== 'rect', {
    path: ['kind'],
    error: "Builtin clip kind 'rect' must match its builtin schema.",
  })
  .describe('Custom clip selected by its registered kind.');

/** 作用域裁剪区域配置 */
export const ClipSchema = union([RectClipSchema, CustomClipSchema]);

/** 裁切 IR 类型：Core 仅提供基础分支，其余 kind 通过 provider 扩展 */
export type IRClip = ZodInfer<typeof ClipSchema>;
