import { strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { OffsetPositionSchema, PolarPositionSchema, PositionSchema, Vector2Schema } from '../position/position';
import { BetweenPositionSchema, NodeTargetSchema } from '../position/target';

/** 非累积相对偏移目标 */
export const RelativeTargetSchema = strictObject({
  relative: Vector2Schema.describe('Cartesian [dx, dy].'),
}).describe('Offset from the relative baseline; later offsets keep using that baseline.');

/** 累积相对偏移目标 */
export const RelativeAccumulateTargetSchema = strictObject({
  relativeAccumulate: Vector2Schema.describe('Cartesian [dx, dy].'),
}).describe('Offset from the relative baseline; the result becomes the baseline for later offsets.');

/** 路径坐标、节点引用与相对目标 */
export const TargetSchema = union([
  PositionSchema,
  PolarPositionSchema,
  NodeTargetSchema,
  RelativeTargetSchema,
  RelativeAccumulateTargetSchema,
  OffsetPositionSchema,
  BetweenPositionSchema,
]);

/** 路径端点目标，支持笛卡尔坐标、极坐标、节点引用、相对偏移及两点插值 */
export type IRTarget = ZodInfer<typeof TargetSchema>;

/** 相对前一 step 终点的偏移；不更新 prevEnd（TikZ `(+x, +y)`） */
export type IRRelativeTarget = ZodInfer<typeof RelativeTargetSchema>;

/** 累积相对偏移；更新 prevEnd（TikZ `(++x, ++y)`） */
export type IRRelativeAccumulateTarget = ZodInfer<typeof RelativeAccumulateTargetSchema>;
