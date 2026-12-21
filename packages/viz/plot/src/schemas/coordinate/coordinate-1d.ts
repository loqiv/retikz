import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { BuiltinPlotCoordinate } from './constants';

/**
 * 一维笛卡尔坐标系方向关键字常量
 * @description 为高频轴向提供语义化关键字：`horizontal` 等价 `0°`（水平向右），`vertical` 等价 `-90°`（竖直向上）；任意角度可直接写有限数值度数
 */
export const Cartesian1DDirectionKeyword = {
  /** 水平向右（等价 `0°`，沿 `+x` 展开） */
  Horizontal: 'horizontal',
  /** 竖直向上（等价 `-90°`，沿 `-y` 展开） */
  Vertical: 'vertical',
} as const;

/** 一维笛卡尔坐标系方向关键字取值 */
export type Cartesian1DDirectionKeyword = ValueOf<typeof Cartesian1DDirectionKeyword>;

/** 校验沿任意方向直线展开的一维笛卡尔坐标系，在可用矩形中居中内接 */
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
    .optional()
    .describe(
      'Line direction — horizontal (= 0 deg, left-to-right), vertical (= -90 deg, bottom-to-top), or any finite angle in degrees; omit = horizontal (default applied during lowering)',
    ),
}).describe(
  '1D cartesian coordinate system: a single position dimension on a centered straight line (rug / timeline / 1D strip / slanted scale)',
);

/** 校验将单个角度维度投影到固定半径圆周的一维极坐标系 */
export const Polar1DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar1D).describe(
    'Discriminator: 1D polar circle; one angular position dimension on a fixed-radius circle (cyclic / periodic data)',
  ),
  angle: NonBlankStringSchema.optional().describe(
    'Scale name for the single angular dimension; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering. Reuses the polar x→angle alias',
  ),
  radius: number()
    .gt(0)
    .max(1)
    .optional()
    .describe(
      'Circle radius as a fraction of the available radius, 0 < r ≤ 1; omit = 1 (outer circle, default applied during lowering)',
    ),
  startAngle: number()
    .optional()
    .describe(
      "Angular range start in degrees; omit = 0 (default applied during lowering). 0 = +x (3 o'clock), sweeping toward +y under screen y-down, matching core polar",
    ),
  endAngle: number()
    .optional()
    .describe('Angular range end in degrees; omit = 360 (full circle, default applied during lowering)'),
}).describe(
  '1D polar coordinate system: a single angular dimension mapped onto a fixed-radius circle (clock face / weekday wheel / periodic rug); reuses the polar angular projection',
);

/** 一维笛卡尔坐标系方向取值：横纵关键字或屏幕坐标系顺时针度数 */
export type Cartesian1DDirection = Cartesian1DDirectionKeyword | number;

/** 一维笛卡尔直线坐标系配置（cartesian1D） */
export type IRPlotCartesian1DCoordinate = ZodInfer<typeof Cartesian1DSchema>;

/** 一维极坐标圆周坐标系配置（polar1D） */
export type IRPlotPolar1DCoordinate = ZodInfer<typeof Polar1DSchema>;
