import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';

/** 一维笛卡尔坐标系方向关键字常量 */
export const Cartesian1DDirectionKeyword = {
  /** 水平向右（等价 `0°`，沿 `+x` 展开） */
  Horizontal: 'horizontal',
  /** 竖直向上（等价 `-90°`，沿 `-y` 展开） */
  Vertical: 'vertical',
} as const;

/** 一维笛卡尔坐标系方向关键字取值 */
export type Cartesian1DDirectionKeyword = ValueOf<typeof Cartesian1DDirectionKeyword>;

/** 一维笛卡尔直线坐标系 */
export const Cartesian1DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Cartesian1D).describe(
    'Discriminator: 1D cartesian line; one position dimension unfolded along a directed line centered inside the available layout rect',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the single position dimension; omit to derive a default scale from the bound field type. Scale-agnostic — supports linear / log / sqrt / time / band',
  ),
  direction: union([
    zodEnum(Cartesian1DDirectionKeyword),
    number().describe('Direction angle in degrees; 0 = +x (right), positive rotates clockwise toward +y'),
  ])
    .default(Cartesian1DDirectionKeyword.Horizontal)
    .describe(
      'Line direction — horizontal (= 0 deg, left-to-right), vertical (= -90 deg, bottom-to-top), or any finite angle in degrees; defaults to horizontal',
    ),
}).describe(
  '1D cartesian coordinate system: a single position dimension on a centered straight line (rug / timeline / 1D strip / slanted scale)',
);

/** 二维笛卡尔坐标系 */
export const Cartesian2DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Cartesian2D).describe(
    'Discriminator: 2D cartesian space, x horizontal / y vertical',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the x (horizontal) channel; omit to derive a default scale from the bound field type',
  ),
  y: NonBlankStringSchema.optional().describe(
    'Scale name for the y (vertical) channel; omit to derive a default scale from the bound field type',
  ),
}).describe('2D cartesian coordinate system; owns the positional scale bindings for x and y');

/** 一维笛卡尔坐标系方向取值：横纵关键字或屏幕坐标系顺时针度数 */
export type Cartesian1DDirection = Cartesian1DDirectionKeyword | number;

/** 一维笛卡尔直线坐标系配置（cartesian1D） */
export type IRPlotCartesian1DCoordinate = ZodInput<typeof Cartesian1DSchema>;
