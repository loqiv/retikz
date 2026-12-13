import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { Vector2 } from '@retikz/math';
import { enum as zodEnum, lazy, number, strictObject, tuple, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import type { SharedPolarPosition } from '../../shared';
import { Anchor } from '../../shared';

/** 校验由两个有限数值组成的笛卡尔坐标 */
export const PositionSchema = tuple([number(), number()]).describe('Cartesian point [x, y].');

/** 校验表示方向或位移的二维有限数值向量 */
export const Vector2Schema = PositionSchema.describe(
  'Cartesian vector [dx, dy], not a point.',
) satisfies ZodType<Vector2>;

/** 校验可嵌套原点引用的极坐标；角度从正 x 轴沿屏幕坐标方向计量 */
export const PolarPositionSchema = strictObject({
  origin: union([
    NonBlankStringSchema,
    PositionSchema,
    lazy((): ZodType<SharedPolarPosition, SharedPolarPosition> => PolarPositionSchema),
  ])
    .optional()
    .describe('Origin; defaults to [0, 0].'),
  angle: number().describe('Degrees clockwise from +x in screen coordinates.'),
  radius: number().describe('Radius or distance in user units.'),
}).describe('Polar position relative to an origin.');

/** 校验从引用点、笛卡尔坐标或极坐标出发的二维偏移位置 */
export const OffsetPositionSchema = strictObject({
  of: union([NonBlankStringSchema, PositionSchema, PolarPositionSchema]),
  offset: tuple([number(), number()]).describe('Offset [dx, dy] from the reference point in user units.'),
}).describe('Offsets a base point; a node ID refers to its center.');

/** 校验从引用对象沿指定方向与间距放置的位置 */
export const AtPositionSchema = strictObject({
  direction: zodEnum(Anchor).describe('Direction from the reference toward the new position.'),
  of: NonBlankStringSchema.describe('Referenced node or coordinate id; must already be defined.'),
  distance: PositiveNumberSchema.optional().describe(
    'Center-to-center distance in user units; falls back to nodeDistance.',
  ),
}).describe('Place relative to an earlier reference.');

/** 笛卡尔坐标 [x, y] */
export type IRPosition = ZodInfer<typeof PositionSchema>;

/** 极坐标位置 IR 类型 */
export type IRPolarPosition = ZodInfer<typeof PolarPositionSchema>;

/** 偏移定位 IR 类型 `{ of, offset }`，与 IRPosition/IRPolarPosition/IRAtPosition union 平级 */
export type IROffsetPosition = ZodInfer<typeof OffsetPositionSchema>;

/** 相对定位 IR 类型 `{ direction, of, distance? }`，与 IRPosition/IRPolarPosition union 平级 */
export type IRAtPosition = ZodInfer<typeof AtPositionSchema>;
