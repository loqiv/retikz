import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject } from 'zod';
import type { input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';

/**
 * Polar2D 相邻位置的连接空间
 * @description polar 先在角度/半径输出空间插值再投影；chord 先投影顶点再以屏幕直线连接
 */
export const PolarInterpolation = {
  /** 极坐标输出空间连续插值 */
  Polar: 'polar',
  /** 屏幕空间顶点直连 */
  Chord: 'chord',
} as const;

/** Polar2D 相邻位置的连接空间取值 */
export type PolarInterpolation = ValueOf<typeof PolarInterpolation>;

/** 校验二维笛卡尔坐标系及其 x、y 位置比例尺绑定 */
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

/** 校验二维极坐标系的角度、半径比例尺与角度范围、内半径几何 */
export const Polar2DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar2D).describe(
    'Discriminator: 2D polar space, angle around the center / radius outward',
  ),
  angle: NonBlankStringSchema.optional().describe(
    'Scale name for the angle role; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering',
  ),
  radius: NonBlankStringSchema.optional().describe(
    'Scale name for the radius role; omit to derive from the bound field type. Its range is set to [innerRadius, outerRadius] units at lowering',
  ),
  startAngle: number()
    .default(0)
    .describe(
      "Angular range start in degrees; 0 = +x (3 o'clock), sweeping toward +y under screen y-down, matching core polar",
    ),
  endAngle: number().default(360).describe('Angular range end in degrees; defaults to a full 360-degree circle'),
  innerRadius: number()
    .min(0)
    .lt(1)
    .default(0)
    .describe('Donut hole radius as a fraction of the outer radius, 0..1 exclusive; 0 = solid disk (no hole)'),
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe(
      'Connection space for fixed-radius boundaries and interpolation-sensitive marks; omit to infer polar for continuous angular scales and chord for discrete angular scales',
    ),
}).describe(
  '2D polar coordinate system; owns the angle / radius scale bindings and the angular sweep / inner-radius geometry',
);

/** 二维极坐标系配置（polar2D） */
export type IRPlotPolar2DCoordinate = ZodInput<typeof Polar2DSchema>;
