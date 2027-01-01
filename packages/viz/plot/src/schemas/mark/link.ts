import {
  AxisLineTargetSchema,
  createPathStepSchema,
  NodeTargetSchema,
  PositionSchema,
  TargetSchema,
} from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import { array, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { PathEncodingSchema, PositionEncodingSchema } from '../channel';
import { ProjectionMode } from '../coordinate';
import {
  createSegmentProjectionProperties,
  markBase,
  MarkPathLabelListSchema,
  PathSharedHostPropertiesSchema,
  PlotMark,
} from './_shared';

const linkProjectionProperties = createSegmentProjectionProperties(
  'Coordinate projection for coordinate endpoints (default); screen-space straight line when an endpoint references a mark',
  'Coordinate-specific segment projection overrides; valid only for coordinate-endpoint links with coordinate projection (rejected for explicit steps, mark targets, and screen projection)',
);

/** 连线图元静态属性配置 */
export const LinkPropertiesSchema = strictObject({
  ...PathSharedHostPropertiesSchema.shape,
  ...linkProjectionProperties,
  label: MarkPathLabelListSchema.optional(),
}).describe('Fixed link properties and construction rules');

/** 图元实例匹配键（数据字段或常量值） */
export const MarkKeySchema = union([
  strictObject({ field: NonBlankStringSchema }),
  strictObject({ value: union([NonBlankStringSchema, number()]) }),
]).describe('Identity field in the current row or constant target identity value');

/** 同视图内的图元实例引用目标 */
export const MarkTargetSchema = strictObject({
  mark: NonBlankStringSchema.describe('Explicit target mark id in the current plot view'),
  key: MarkKeySchema.describe('Target identity value or field in the current connection row'),
  anchor: NodeTargetSchema.shape.anchor,
  offset: NodeTargetSchema.shape.offset,
  boundary: NodeTargetSchema.shape.boundary,
}).describe('Addressable mark instance target in the same plot view');

/** 连线端点目标（数据位置或图元实例） */
export const LinkEndpointSchema = union([PositionEncodingSchema, MarkTargetSchema]).describe(
  'Link endpoint: coordinate position encoding or addressable mark instance target',
);

/** 连线步骤目标（绘图目标、数据位置或图元实例） */
const PlotLinkStepTargetSchema = union([TargetSchema, PositionEncodingSchema, MarkTargetSchema]).describe(
  'Link step target: drawing-space target, data position encoding, or mark instance reference',
);

/** 连线步骤控制点（绘图坐标或数据位置） */
const PlotLinkStepControlSchema = union([PositionSchema, PositionEncodingSchema]).describe(
  'Link step Bezier control point: absolute drawing position or data position encoding',
);

/** 单轴连线步骤目标（局部轴目标、数据位置或图元实例） */
const PlotLinkStepAxisTargetSchema = union([AxisLineTargetSchema, PositionEncodingSchema, MarkTargetSchema]).describe(
  'Link axis-line step target: local axis target, data position encoding, or mark reference',
);

/** 支持数据绑定的连线构造步骤 */
export const PlotLinkStepSchema = createPathStepSchema(
  PlotLinkStepTargetSchema,
  PlotLinkStepControlSchema,
  PlotLinkStepAxisTargetSchema,
).describe('Link construction after data position projection, with Core geometry parameters');

/** 连线图元字段编码（起止端点或显式步骤） */
export const LinkMarkEncodingSchema = union([
  strictObject({
    ...PathEncodingSchema.shape,
    from: LinkEndpointSchema,
    to: LinkEndpointSchema,
  }),
  strictObject({
    ...PathEncodingSchema.shape,
    steps: array(PlotLinkStepSchema).min(2),
  }),
]).describe('Per-row link encodings: either explicit from/to endpoints or constructed steps');

/** 逐行连线图元配置（两点连线或显式步骤路径） */
export const LinkMarkSchema = strictObject({
  type: literal(PlotMark.Link),
  ...markBase,
  encodings: LinkMarkEncodingSchema,
  properties: LinkPropertiesSchema.optional(),
})
  .superRefine((mark, context) => {
    const { properties } = mark;
    if (properties === undefined) return;
    const issue = (path: Array<string | number>, message: string) =>
      context.addIssue({ code: 'custom', path, message });

    if ('steps' in mark.encodings) {
      if (properties.projection !== undefined)
        issue(['properties', 'projection'], 'Explicit steps cannot use projection');
      if (properties.projectionOptions !== undefined)
        issue(['properties', 'projectionOptions'], 'Explicit steps cannot use projectionOptions');
    } else {
      const hasMarkTarget = 'mark' in mark.encodings.from || 'mark' in mark.encodings.to;
      if (hasMarkTarget && properties.projection === ProjectionMode.Coordinate)
        issue(['properties', 'projection'], 'Mark references cannot use coordinate projection');
      if (hasMarkTarget && properties.projectionOptions !== undefined)
        issue(['properties', 'projectionOptions'], 'Mark references cannot use projectionOptions');
      if (properties.projection === ProjectionMode.Screen && properties.projectionOptions !== undefined)
        issue(['properties', 'projectionOptions'], 'Screen link projection cannot use projectionOptions');
    }
  })
  .describe('Per-row link mark (endpoint connections or explicit step paths)');

/** 同一视图内图元实例引用目标 */
export type IRPlotMarkTarget = ZodInfer<typeof MarkTargetSchema>;

/** 端点目标，可为坐标位置编码或 Mark 实例引用 */
export type IRPlotLinkEndpoint = ZodInfer<typeof LinkEndpointSchema>;

/** 数据绑定连接步骤可引用的目标，支持绘图坐标、数据位置编码或图元实例引用 */
export type IRPlotLinkStepTarget = ZodInfer<typeof PlotLinkStepTargetSchema>;

/** 数据绑定连接步骤 IR */
export type IRPlotLinkStep = ZodInput<typeof PlotLinkStepSchema>;

/** 连线图元独立于起止端点或步骤几何的外观字段编码 */
export type IRPlotLinkAppearanceEncoding = ZodInfer<typeof PathEncodingSchema>;

/** 连接图元 IR，用于绘制两点连线、参考线或图元关联路径 */
export type IRPlotLinkMark = ZodInput<typeof LinkMarkSchema>;
