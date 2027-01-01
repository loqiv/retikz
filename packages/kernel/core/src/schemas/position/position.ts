import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { Vector2 } from '@retikz/math';
import { enum as zodEnum, lazy, literal, number, strictObject, tuple, union } from 'zod';
import type { ZodType, infer as ZodInfer } from 'zod';

import type { SharedPolarPosition } from '../../shared';
import { Anchor } from '../../shared';
import { PositionDistanceSchema } from '../style/primitives';

const NonZeroComponentSchema = union([number().negative(), PositiveNumberSchema]);

/** 二维笛卡尔坐标点 */
export const PositionSchema = tuple([number(), number()]).describe('Cartesian point [x, y].');

/** 二维方向或位移向量 */
export const Vector2Schema = PositionSchema.describe(
  'Cartesian vector [dx, dy], not a point.',
) satisfies ZodType<Vector2>;

/** 至少有一个分量非零的二维方向向量 */
export const NonZeroVector2Schema = union([
  tuple([NonZeroComponentSchema, number()]),
  tuple([literal(0), NonZeroComponentSchema]),
]).describe('Cartesian direction vector [dx, dy] with at least one nonzero component.') satisfies ZodType<Vector2>;

/** 相对原点的极坐标位置 */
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

/** 基于参考点的二维偏移位置 */
export const OffsetPositionSchema = strictObject({
  of: union([NonBlankStringSchema, PositionSchema, PolarPositionSchema]),
  offset: tuple([number(), number()]).describe('Offset [dx, dy] from the reference point in user units.'),
}).describe('Offsets a base point; a node ID refers to its center.');

/** 相对参考对象的方向间距定位 */
export const AtPositionSchema = strictObject({
  direction: zodEnum(Anchor).describe('Direction from the reference toward the new position.'),
  of: NonBlankStringSchema.describe('Referenced node or coordinate id; must already be defined.'),
  distance: PositionDistanceSchema.optional().describe(
    'Center-to-center distance in user units (finite number, including 0 or negative for reverse offset) or theme spacing token ($spacing.xs..xl); falls back to defaults.position.distance (24).',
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
