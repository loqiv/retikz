import { GraphicElementOpacitySchema, GraphicStrokeSchema } from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import { CurveInterpolation } from '@retikz/math';
import { boolean, literal, never, strictObject, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { PathEncodingSchema, PositionBindingSchema, PositionEncodingSchema } from '../channel';
import { ProjectionMode } from '../coordinate';
import {
  createSegmentProjectionProperties,
  markBase,
  MarkPathLabelListSchema,
  PlotMark,
  StrokePathSharedHostPropertiesSchema,
} from './_shared';

/** 开放轨迹跨缺值连接段的默认虚线模式 */
export const DEFAULT_CONNECT_NULLS_DASH_PATTERN: readonly [number, number] = [6, 4];

/** 路径相邻点之间的连接方式 */
export const PathCurve = CurveInterpolation;

/** 路径曲线插值策略取值 */
export type PathCurve = CurveInterpolation;

const SCREEN_SPLINE_CURVES: ReadonlySet<PathCurve> = new Set([
  PathCurve.Basis,
  PathCurve.Cardinal,
  PathCurve.CatmullRom,
  PathCurve.MonotoneX,
  PathCurve.MonotoneY,
  PathCurve.Natural,
]);

/** 开放路径跨缺值桥接段的描边覆盖样式 */
export const PlotPathConnectNullsStyleSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  ...GraphicElementOpacitySchema.shape,
  dashPattern: GraphicStrokeSchema.shape.dashPattern.unwrap().default([...DEFAULT_CONNECT_NULLS_DASH_PATTERN]),
}).describe(
  'Stroke overrides for bridges across missing projected points in an open unfilled path; dashPattern defaults to [6, 4]',
);

/** 路径图元下边界编码（严格互斥单坐标角色：`y` 或 `x`） */
export const PathBaselineEncodingSchema = union([
  strictObject({
    y: PositionBindingSchema.describe('Baseline binding along the y role (vertical area or radial baseline)'),
    x: never().optional(),
  }).describe('Vertical or radial baseline closing the path along the y role; x is not allowed'),
  strictObject({
    x: PositionBindingSchema.describe('Baseline binding along the x role (horizontal area baseline)'),
    y: never().optional(),
  }).describe('Horizontal baseline closing the path along the x role; y is not allowed'),
]).describe(
  'Return-edge baseline along a single role (y or x) that closes the trajectory into an area or band without needing closed: true. Data-space { field } / { value } bindings participate in role domain inference and require linear/discrete scales; { fraction } anchors to the final coordinate role range without altering domain and works on log/nonlinear scales',
);

/** 路径图元静态属性配置 */
export const PathPropertiesSchema = strictObject({
  ...StrokePathSharedHostPropertiesSchema.shape,
  closed: boolean()
    .optional()
    .describe(
      'Connect the last point back to the first into a loop; omit to inherit the coordinate default (true for cyclic coordinates, false otherwise). Orthogonal to encodings.baseline (set closed: true alongside baseline only when both outline and baseline should form closed loops)',
    ),
  connectNulls: union([boolean(), PlotPathConnectNullsStyleSchema])
    .optional()
    .describe(
      'False or omitted splits at invalid projected points. True or an object bridges open unfilled paths with a default dashed stroke; object fields override bridge stroke only. Closed, baseline-closed, or filled paths accept boolean only',
    ),
  curve: zodEnum(PathCurve).optional().describe('Connection curve between adjacent ordered points; default linear'),
  ...createSegmentProjectionProperties(
    'Geometry projection mode: coordinate-space polyline projection (default for linear/step) or screen-space vertex connection (required for splines, optional for linear/step)',
    'Coordinate-specific segment/polyline projection overrides; valid only when projecting in coordinate space',
  ),
  label: MarkPathLabelListSchema.optional().describe('Host labels attached to the path'),
}).describe('Fixed trajectory path properties and construction rules');

/** 路径图元字段编码 */
export const PathMarkEncodingSchema = strictObject({
  ...PathEncodingSchema.shape,
  position: PositionEncodingSchema,
  series: NonBlankStringSchema.optional(),
  order: NonBlankStringSchema.optional(),
  baseline: PathBaselineEncodingSchema.optional(),
}).describe(
  'Collective path field encodings: ordered vertex positions, optional series splitting, ordering, and return-edge baseline',
);

/** 路径图元配置（折线、曲线、面积或雷达轮廓） */
export const PathMarkSchema = strictObject({
  type: literal(PlotMark.Path),
  ...markBase,
  encodings: PathMarkEncodingSchema,
  properties: PathPropertiesSchema.optional(),
})
  .superRefine((mark, context) => {
    const { properties } = mark;
    const issue = (path: Array<string | number>, message: string) =>
      context.addIssue({ code: 'custom', path, message });

    const isScreenSpline = properties?.curve !== undefined && SCREEN_SPLINE_CURVES.has(properties.curve);
    if (isScreenSpline && properties.projection === ProjectionMode.Coordinate)
      issue(['properties', 'projection'], 'Coordinate projection is not supported on screen-space spline curves');

    if (isScreenSpline && properties.projectionOptions !== undefined)
      issue(
        ['properties', 'projectionOptions'],
        'properties.projectionOptions is not supported on screen-space spline curves',
      );

    if (properties?.projection === ProjectionMode.Screen && properties.projectionOptions !== undefined)
      issue(['properties', 'projectionOptions'], 'Screen path projection cannot use projectionOptions');

    const hasBaseline = mark.encodings.baseline !== undefined;
    if (
      typeof properties?.connectNulls === 'object' &&
      (properties.closed === true || hasBaseline || (properties.fill !== undefined && properties.fill !== 'none'))
    )
      issue(
        ['properties', 'connectNulls'],
        'connectNulls stroke configuration requires an open unfilled path (not closed, encodings.baseline, or filled); use boolean connectNulls instead',
      );
  })
  .describe('Data trajectory path mark (lines, curves, areas, and radar outlines)');

/** 路径图元下边界编码配置（单坐标角色 `y` 或 `x` 的位置绑定） */
export type IRPlotPathBaselineEncoding = ZodInfer<typeof PathBaselineEncodingSchema>;

/** 路径图元 IR，用于绘制折线、曲线、面积或闭合轮廓 */
export type IRPlotPathMark = ZodInput<typeof PathMarkSchema>;
