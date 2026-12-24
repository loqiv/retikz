import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';

/** Polar2D 相邻位置的连接空间 */
export const PolarInterpolation = {
  /** 先在角度与半径输出空间连续插值再投影 */
  Polar: 'polar',
  /** 先投影顶点再以屏幕空间直线连接 */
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

/** 校验 Polar2D 区间单元投影覆盖选项（通过 `properties.projection` 传入） */
export const Polar2DCellProjectionSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar2D cell-boundary override; omit to inherit the resolved coordinate interpolation'),
  padAngle: NonNegativeNumberSchema.optional().describe(
    'Angular gap in degrees applied to polar cells; each cell shrinks by half this angle on both sides before sector or chord-contour projection',
  ),
  pull: NonNegativeNumberSchema.optional().describe(
    'Static radial offset in user units for polar cells; moves the local projection center along the final mid angle before sector or chord-contour projection',
  ),
}).describe('Polar2D cell projection overrides accepted by projectCell-capable marks under polar2D');

/** 校验 Polar2D 线段与轨迹投影覆盖选项（通过 `properties.projection` 传入） */
export const Polar2DSegmentProjectionSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar2D connection-space override; omit to inherit the resolved coordinate interpolation'),
}).describe('Polar2D segment and polyline projection overrides accepted under polar2D');

/** 二维极坐标系配置（polar2D） */
export type IRPlotPolar2DCoordinate = ZodInput<typeof Polar2DSchema>;

/** Polar2D 单元投影覆盖配置 */
export type IRPlotPolar2DCellProjection = ZodInfer<typeof Polar2DCellProjectionSchema>;

/** Polar2D 线段与轨迹投影覆盖配置 */
export type IRPlotPolar2DSegmentProjection = ZodInfer<typeof Polar2DSegmentProjectionSchema>;
