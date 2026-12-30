import {
  GraphicElementOpacitySchema,
  GraphicStrokeSchema,
  PathDecorationSchema,
  PathGeometrySchema,
} from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { boolean, discriminatedUnion, literal, number, strictObject, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { PathEncodingSchema, PositionEncodingSchema } from '../channel';
import { PlotSegmentProjectionOptionsSchema, ProjectionMode } from '../coordinate';
import { markBase, MarkPathLabelListSchema, PathSharedHostPropertiesSchema, PlotMark } from './_shared';

/** 开放轨迹跨缺值连接段的默认虚线模式 */
export const DEFAULT_CONNECT_NULLS_DASH_PATTERN: readonly [number, number] = [6, 4];

/** 路径相邻点之间的连接方式 */
export const PathCurve = {
  /** 折线直连 */
  Linear: 'linear',
  /** 中点阶梯线 */
  Step: 'step',
  /** 前置阶梯线 */
  StepBefore: 'stepBefore',
  /** 后置阶梯线 */
  StepAfter: 'stepAfter',
  /** B 样条平滑曲线 */
  Basis: 'basis',
  /** 基数样条曲线 */
  Cardinal: 'cardinal',
  /** Catmull-Rom 穿点平滑曲线 */
  CatmullRom: 'catmullRom',
  /** 沿 X 轴单调的三次插值曲线 */
  MonotoneX: 'monotoneX',
  /** 沿 Y 轴单调的三次插值曲线 */
  MonotoneY: 'monotoneY',
  /** 自然三次样条曲线 */
  Natural: 'natural',
} as const;

/** 路径曲线插值策略取值 */
export type PathCurve = ValueOf<typeof PathCurve>;

const SCREEN_SPLINE_CURVES: ReadonlySet<PathCurve> = new Set([
  PathCurve.Basis,
  PathCurve.Cardinal,
  PathCurve.CatmullRom,
  PathCurve.MonotoneX,
  PathCurve.MonotoneY,
  PathCurve.Natural,
]);

/** PathMark 静态闭合策略 */
export const PathClosureKind = {
  /** 末点直接回连起点闭合 */
  Cycle: 'cycle',
  /** 上沿回到常量基线后闭合，形成常规面积区域 */
  Baseline: 'baseline',
} as const;

/** PathMark 静态闭合策略取值 */
export type PathClosureKind = ValueOf<typeof PathClosureKind>;

/** 开放路径跨缺值桥接段的描边覆盖样式 */
export const PlotPathConnectNullsStyleSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  ...GraphicElementOpacitySchema.shape,
  dashPattern: GraphicStrokeSchema.shape.dashPattern.unwrap().default([...DEFAULT_CONNECT_NULLS_DASH_PATTERN]),
}).describe(
  'Stroke overrides for bridges across missing projected points in an open unfilled path; dashPattern defaults to [6, 4]',
);

const PathCycleClosureSchema = strictObject({
  kind: literal(PathClosureKind.Cycle).describe('Cycle closure: connect the final point back to the first point'),
}).describe('Path cycle closure: closes the path as a polygon; set fill to render an area');

const PathBaselineClosureSchema = strictObject({
  kind: literal(PathClosureKind.Baseline).describe(
    'Baseline closure: return from the upper outline to a baseline value',
  ),
  baseline: number()
    .optional()
    .describe(
      'Constant baseline value for the return edge; omit to use 0 when it is inside the value-axis domain, otherwise the nearest value-axis domain edge. Finite-only to keep the IR JSON round-trippable',
    ),
}).describe('Path baseline closure: closes the upper outline down to a baseline; set fill to render an area');

/** 路径静态闭合策略（首尾循环或常量基线） */
export const PathClosureSchema = discriminatedUnion('kind', [
  PathCycleClosureSchema,
  PathBaselineClosureSchema,
]).describe(
  'Static path closure strategy: cycle or constant baseline. Providing closure makes PathMark geometrically closed; per-row stacked baseline is declared via encodings.closure.baseline',
);

/** 路径图元静态属性配置 */
export const PathPropertiesSchema = strictObject({
  ...PathSharedHostPropertiesSchema.shape,
  ...PathDecorationSchema.omit({ label: true }).shape,
  ...PathGeometrySchema.pick({ cornerRadius: true }).shape,
  closed: boolean()
    .optional()
    .describe(
      'Connect the last point back to the first, closing the path into a polygon; omit to inherit the active coordinate default (true for cyclic coordinates, false otherwise)',
    ),
  connectNulls: union([boolean(), PlotPathConnectNullsStyleSchema])
    .optional()
    .describe(
      'False or omitted splits at invalid projected points. True or an object bridges open unfilled paths with a default dashed stroke; object fields override bridge stroke only. Closed or filled paths accept boolean only',
    ),
  closure: PathClosureSchema.optional().describe(
    'Close the path using a cycle or a constant baseline; mutually exclusive with encodings.closure.baseline. Set fill when the closed path should render as an area',
  ),
  curve: zodEnum(PathCurve).optional().describe('Connection curve between adjacent ordered points; default linear'),
  projection: zodEnum(ProjectionMode)
    .optional()
    .describe(
      'Geometry projection mode: coordinate-space polyline projection (default for linear/step) or screen-space vertex connection (required for splines, optional for linear/step)',
    ),
  projectionOptions: PlotSegmentProjectionOptionsSchema.optional().describe(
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
  closure: strictObject({
    baseline: NonBlankStringSchema.describe(
      'Per-row lower-bound field closing the upper outline into a stacked area or band',
    ),
  })
    .optional()
    .describe('Per-row stacked baseline closure encoding; mutually exclusive with properties.closure'),
}).describe(
  'Collective path field encodings: ordered vertex positions, optional series splitting, and per-row closure',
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

    if (properties?.closure !== undefined && mark.encodings.closure !== undefined)
      issue(['properties', 'closure'], 'Static properties.closure cannot be combined with encodings.closure.baseline');

    if (properties?.closure?.kind === PathClosureKind.Cycle && properties.closed === false)
      issue(['properties', 'closed'], 'properties.closed=false conflicts with cycle closure');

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

    const hasClosure = properties?.closure !== undefined || mark.encodings.closure !== undefined;
    if (
      typeof properties?.connectNulls === 'object' &&
      (properties.closed === true || hasClosure || (properties.fill !== undefined && properties.fill !== 'none'))
    )
      issue(['properties', 'connectNulls'], 'connectNulls stroke configuration requires an open unfilled path');
  })
  .describe('Data trajectory path mark (lines, curves, areas, and radar outlines)');

/** 路径静态闭合策略配置（循环闭合或常量基线） */
export type IRPlotPathClosure = ZodInfer<typeof PathClosureSchema>;

/** 路径图元 IR，用于绘制折线、曲线、面积或闭合轮廓 */
export type IRPlotPathMark = ZodInput<typeof PathMarkSchema>;
