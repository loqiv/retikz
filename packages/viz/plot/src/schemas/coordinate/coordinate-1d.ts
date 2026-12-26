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

/** 一维极坐标圆周坐标系 */
export const Polar1DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar1D).describe(
    'Discriminator: 1D polar circle; one angular position dimension on a fixed-radius circle (cyclic / periodic data)',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the x (angular) dimension; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering',
  ),
  radius: number()
    .gt(0)
    .max(1)
    .default(1)
    .describe('Circle radius as a fraction of the available radius, 0 < r ≤ 1; defaults to 1 (outer circle)'),
  startAngle: number()
    .default(0)
    .describe(
      "Angular range start in degrees; defaults to 0. 0 = +x (3 o'clock), sweeping toward +y under screen y-down, matching core polar",
    ),
  endAngle: number().default(360).describe('Angular range end in degrees; defaults to 360 (full circle)'),
}).describe(
  '1D polar coordinate system: a single angular dimension mapped onto a fixed-radius circle (clock face / weekday wheel / periodic rug); reuses the polar angular projection',
);

/** 一维笛卡尔坐标系方向取值：横纵关键字或屏幕坐标系顺时针度数 */
export type Cartesian1DDirection = Cartesian1DDirectionKeyword | number;

/** 一维笛卡尔直线坐标系配置（cartesian1D） */
export type IRPlotCartesian1DCoordinate = ZodInput<typeof Cartesian1DSchema>;

/** 一维极坐标圆周坐标系配置（polar1D） */
export type IRPlotPolar1DCoordinate = ZodInput<typeof Polar1DSchema>;
