import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NormalizedFractionSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { enum as zodEnum, never, number, strictObject, union } from 'zod';

/** 位置输入引用的最终坐标角色范围归一化关键字 */
export const PositionFractionKeyword = {
  /** 最终映射范围的起点（等价 `0`），跟随范围反转 */
  Start: 'start',
  /** 最终映射范围的中点（等价 `0.5`） */
  Center: 'center',
  /** 最终映射范围的终点（等价 `1`），跟随范围反转 */
  End: 'end',
} as const;

/** 位置输入引用的最终坐标角色范围归一化关键字取值 */
export type PositionFractionKeyword = ValueOf<typeof PositionFractionKeyword>;

/** 最终坐标角色范围上的归一化位置（关键字或 `[0, 1]` 实数） */
export const PositionFractionSchema = union([zodEnum(PositionFractionKeyword), NormalizedFractionSchema]).describe(
  'Normalized position within the final coordinate role range: start (0), center (0.5), end (1), or a [0, 1] fraction',
);

/** 最终坐标角色范围上的归一化位置取值 */
export type PositionFraction = ZodInfer<typeof PositionFractionSchema>;

/** 位置通道单维输入（字段、常量或范围归一化比例） */
export const PositionBindingSchema = union([
  strictObject({ field: NonBlankStringSchema.describe('Field path in the final mark data view') }),
  strictObject({ value: union([number(), NonBlankStringSchema]).describe('Constant data-space value') }),
  strictObject({ fraction: PositionFractionSchema }),
]).describe('Exclusive field, constant value, or normalized coordinate role range fraction');

/** 一维位置编码（仅 x） */
export const Position1DEncodingSchema = strictObject({
  x: PositionBindingSchema,
  y: never().optional(),
  z: never().optional(),
}).describe('One-dimensional position: x is required; y and z are not allowed');

/** 二维位置编码（x、y） */
export const Position2DEncodingSchema = strictObject({
  x: PositionBindingSchema,
  y: PositionBindingSchema,
  z: never().optional(),
}).describe('Two-dimensional position: x and y are required; z is not allowed');

/** 三维位置编码（x、y、z） */
export const Position3DEncodingSchema = strictObject({
  x: PositionBindingSchema,
  y: PositionBindingSchema,
  z: PositionBindingSchema,
}).describe('Three-dimensional position: x, y and z are required');

/** 一至三维位置编码 */
export const PositionEncodingSchema = union([
  Position2DEncodingSchema,
  Position1DEncodingSchema,
  Position3DEncodingSchema,
]).describe('Position inputs with consecutive roles: x, x/y, or x/y/z');

/** 字段、数据空间常量或最终范围归一化比例的位置输入 */
export type IRPlotPositionBinding = ZodInfer<typeof PositionBindingSchema>;

/** 一维位置编码，x 必填，不允许提供 y、z */
export type IRPlotPosition1DEncoding = ZodInfer<typeof Position1DEncodingSchema>;

/** 二维位置编码，x、y 必填，不允许提供 z */
export type IRPlotPosition2DEncoding = ZodInfer<typeof Position2DEncodingSchema>;

/** 三维位置编码，x、y、z 均必填 */
export type IRPlotPosition3DEncoding = ZodInfer<typeof Position3DEncodingSchema>;

/** 从 x 开始连续提供坐标角色的一至三维位置绑定 */
export type IRPlotPositionEncoding = ZodInfer<typeof PositionEncodingSchema>;
