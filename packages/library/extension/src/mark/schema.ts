import { Side } from '@retikz/core';
import { PositiveNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { boolean, literal, number, strictObject, union, enum as zodEnum } from 'zod';

/** 无参数路径标记的空参数对象 */
export const EmptyMarkParamsSchema = strictObject({}).describe('Empty parameter object for parameterless path marks.');

/** 圆内加号路径标记参数 */
export const OplusMarkParamsSchema = strictObject({
  filled: boolean().default(false).describe('Whether to fill the circular backdrop before stroking the cross.'),
}).describe('Parameters for the oplus path mark.');

/** 圆内叉号路径标记参数 */
export const OtimesMarkParamsSchema = strictObject({
  filled: boolean()
    .default(false)
    .describe('Whether to fill the circular backdrop before stroking the diagonal cross.'),
}).describe('Parameters for the otimes path mark.');

/** 辐射米字星路径标记参数 */
export const AsteriskMarkParamsSchema = strictObject({
  rays: union([literal(6), literal(8)])
    .default(6)
    .describe('Number of radiating rays (6 or 8).'),
}).describe('Parameters for the asterisk path mark.');

/** 刻度线路径标记参数 */
export const TicksMarkParamsSchema = strictObject({
  count: union([literal(1), literal(2), literal(3)])
    .default(1)
    .describe('Number of parallel tick lines (1, 2, or 3).'),
  angle: number()
    .min(-60)
    .max(60)
    .default(0)
    .describe('Tilt angle in degrees relative to the path normal (-60 to 60).'),
  spacing: PositiveNumberSchema.default(2.5).describe('Local center-to-center spacing between adjacent ticks.'),
}).describe('Parameters for the ticks path mark.');

/** 多重折角路径标记参数 */
export const ChevronsMarkParamsSchema = strictObject({
  count: union([literal(1), literal(2), literal(3)])
    .default(2)
    .describe('Number of chevron strokes along the tangent direction (1, 2, or 3).'),
  spacing: PositiveNumberSchema.default(2.8).describe('Local center-to-center spacing between adjacent chevrons.'),
}).describe('Parameters for the chevrons path mark.');

/** 半填充圆路径标记参数 */
export const HalfCircleMarkParamsSchema = strictObject({
  side: zodEnum([Side.Top, Side.Bottom, Side.Left, Side.Right])
    .default(Side.Left)
    .describe('Which half of the circle is filled.'),
}).describe('Parameters for the halfCircle path mark.');

/** 路径断口标记参数 */
export const BreakMarkParamsSchema = strictObject({
  style: zodEnum(['wave', 'zigzag']).default('wave').describe('Contour style of the paired break lines.'),
}).describe('Parameters for the breakMark path mark.');

/** 校验并补齐默认值后的圆内加号标记参数 */
export type OplusMarkParams = ZodInfer<typeof OplusMarkParamsSchema>;

/** 校验并补齐默认值后的圆内叉号标记参数 */
export type OtimesMarkParams = ZodInfer<typeof OtimesMarkParamsSchema>;

/** 校验并补齐默认值后的辐射米字星标记参数 */
export type AsteriskMarkParams = ZodInfer<typeof AsteriskMarkParamsSchema>;

/** 校验并补齐默认值后的刻度线标记参数 */
export type TicksMarkParams = ZodInfer<typeof TicksMarkParamsSchema>;

/** 校验并补齐默认值后的多重折角标记参数 */
export type ChevronsMarkParams = ZodInfer<typeof ChevronsMarkParamsSchema>;

/** 校验并补齐默认值后的半填充圆标记参数 */
export type HalfCircleMarkParams = ZodInfer<typeof HalfCircleMarkParamsSchema>;

/** 校验并补齐默认值后的路径断口标记参数 */
export type BreakMarkParams = ZodInfer<typeof BreakMarkParamsSchema>;
