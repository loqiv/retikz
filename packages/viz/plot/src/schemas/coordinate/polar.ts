import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { BuiltinPlotCoordinate } from './constants';

/** 极坐标相邻位置的连接空间 */
export const PolarInterpolation = {
  /** 先在角度与半径输出空间连续插值再投影 */
  Polar: 'polar',
  /** 先投影顶点再以屏幕空间直线连接 */
  Chord: 'chord',
} as const;

/** 极坐标相邻位置的连接空间取值 */
export type PolarInterpolation = ValueOf<typeof PolarInterpolation>;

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
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe(
      'Connection space for fixed-radius boundaries and segment projections; omit to infer polar for continuous angular scales and chord for discrete angular scales',
    ),
}).describe(
  '1D polar coordinate system: a single angular dimension mapped onto a fixed-radius circle (clock face / weekday wheel / periodic rug); reuses the polar angular projection',
);

/** 二维极坐标系 */
export const Polar2DSchema = strictObject({
  type: literal(BuiltinPlotCoordinate.Polar2D).describe(
    'Discriminator: 2D polar space, x maps to angle around the center / y maps to radius outward',
  ),
  x: NonBlankStringSchema.optional().describe(
    'Scale name for the x (angular) role; omit to derive from the bound field type. Its range is set to [startAngle, endAngle] degrees at lowering',
  ),
  y: NonBlankStringSchema.optional().describe(
    'Scale name for the y (radial) role; omit to derive from the bound field type. Its range is set to [innerRadius, outerRadius] units at lowering',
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
  '2D polar coordinate system; owns the x (angular) / y (radial) scale bindings and the angular sweep / inner-radius geometry',
);

/** Polar2D 单元投影覆写选项 */
export const Polar2DCellProjectionOptionsSchema = strictObject({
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

/** Polar 线段与轨迹投影覆写选项 */
export const Polar2DSegmentProjectionOptionsSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar connection-space override; omit to inherit the resolved coordinate interpolation'),
}).describe('Polar segment and polyline projection overrides accepted under polar1D and polar2D');

/** 一维极坐标圆周坐标系配置（polar1D） */
export type IRPlotPolar1DCoordinate = ZodInput<typeof Polar1DSchema>;

/** 二维极坐标系配置（polar2D） */
export type IRPlotPolar2DCoordinate = ZodInput<typeof Polar2DSchema>;

/** Polar2D 单元投影覆写选项 */
export type IRPlotPolar2DCellProjectionOptions = ZodInfer<typeof Polar2DCellProjectionOptionsSchema>;

/** Polar2D 线段与轨迹投影覆写选项 */
export type IRPlotPolar2DSegmentProjectionOptions = ZodInfer<typeof Polar2DSegmentProjectionOptionsSchema>;
