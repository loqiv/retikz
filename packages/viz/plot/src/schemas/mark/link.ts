import {
  AxisLineTargetSchema,
  createPathStepSchema,
  NodeTargetSchema,
  PathDecorationSchema,
  PathGeometrySchema,
  PositionSchema,
  TargetSchema,
} from '@retikz/core';
import { CenterlineRibbonPathOptionsSchema, RibbonLabelSchema } from '@retikz/extension';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, discriminatedUnion, literal, number, strictObject, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { ChannelSchema, PathEncodingSchema, PositionEncodingSchema } from '../channel';
import { PlotSegmentProjectionOptionsSchema, ProjectionMode } from '../coordinate';
import {
  createMarkLabelListSchema,
  markBase,
  MarkPathLabelListSchema,
  PathSharedHostPropertiesSchema,
  PlotMark,
} from './_shared';

/** LinkMark 支持的几何渲染形态 */
export const LinkMarkKind = {
  /** 描边连接或显式步骤路径 */
  Stroke: 'stroke',
  /** 带中心线宽度的丝带几何路径 */
  Ribbon: 'ribbon',
} as const;

/** LinkMark 几何渲染形态取值 */
export type LinkMarkKind = ValueOf<typeof LinkMarkKind>;

const PlotRibbonLabelSchema = RibbonLabelSchema.extend({
  text: RibbonLabelSchema.shape.text.optional(),
  displayFormat: NonBlankStringSchema.optional().describe(
    'd3-format or UTC d3-time-format specifier for formatted label values',
  ),
});

const PlotRibbonLabelsSchema = createMarkLabelListSchema(
  PlotRibbonLabelSchema,
  'Host labels attached to the ribbon centerline',
);

/** 丝带连线的中心线宽度与端帽配置 */
export const PlotLinkRibbonSchema = CenterlineRibbonPathOptionsSchema.omit({ mode: true, label: true })
  .partial()
  .describe('Centerline ribbon options for LinkMark; width may also be supplied by encodings.ribbon');

/** 描边连线静态属性配置 */
export const StrokeLinkPropertiesSchema = strictObject({
  kind: literal(LinkMarkKind.Stroke).optional().describe('Link geometry kind discriminator; omitted means stroke'),
  ...PathSharedHostPropertiesSchema.shape,
  ...PathDecorationSchema.omit({ label: true }).shape,
  ...PathGeometrySchema.pick({ cornerRadius: true }).shape,
  projection: zodEnum(ProjectionMode)
    .optional()
    .describe(
      'Coordinate projection for coordinate endpoints (default); screen-space straight line when an endpoint references a mark',
    ),
  projectionOptions: PlotSegmentProjectionOptionsSchema.optional().describe(
    'Coordinate-specific segment projection overrides; valid only for coordinate-endpoint links with coordinate projection (rejected for explicit steps, mark targets, and screen projection)',
  ),
  label: MarkPathLabelListSchema.optional().describe('Host labels attached to the stroke link'),
}).describe('Fixed stroke link properties and construction rules');

/** 丝带连线静态属性配置 */
export const RibbonLinkPropertiesSchema = strictObject({
  kind: literal(LinkMarkKind.Ribbon).describe('Link geometry kind discriminator: centerline ribbon geometry'),
  ...PathSharedHostPropertiesSchema.shape,
  ribbon: PlotLinkRibbonSchema.optional(),
  projection: zodEnum(ProjectionMode)
    .optional()
    .describe(
      'Coordinate projection for coordinate endpoints (default); screen-space straight line when an endpoint references a mark',
    ),
  projectionOptions: PlotSegmentProjectionOptionsSchema.optional().describe(
    'Coordinate-specific segment projection overrides; valid only for coordinate-endpoint links with coordinate projection (rejected for explicit steps, mark targets, and screen projection)',
  ),
  label: PlotRibbonLabelsSchema.optional().describe('Host labels attached to the ribbon centerline'),
}).describe('Fixed ribbon link properties and construction rules');

/** 连线图元静态属性配置（描边或丝带） */
export const LinkPropertiesSchema = discriminatedUnion('kind', [
  StrokeLinkPropertiesSchema,
  RibbonLinkPropertiesSchema,
]).describe('Fixed link properties and construction rules (stroke or ribbon)');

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

/** 连线图元外观与丝带宽度字段编码 */
export const LinkMarkAppearanceEncodingSchema = strictObject({
  ...PathEncodingSchema.shape,
  ribbon: strictObject({ width: ChannelSchema.optional(), endWidth: ChannelSchema.optional() })
    .refine(ribbon => ribbon.width !== undefined || ribbon.endWidth !== undefined, {
      message: 'Ribbon width encoding requires width or endWidth',
    })
    .optional()
    .describe('Ribbon widths in drawing units after optional channel scaling'),
}).describe('Shared appearance and ribbon width encodings for LinkMark');

/** 连线图元字段编码（起止端点或显式步骤） */
export const LinkMarkEncodingSchema = union([
  strictObject({
    ...LinkMarkAppearanceEncodingSchema.shape,
    from: LinkEndpointSchema,
    to: LinkEndpointSchema,
  }),
  strictObject({
    ...LinkMarkAppearanceEncodingSchema.shape,
    steps: array(PlotLinkStepSchema).min(2),
  }),
]).describe('Per-row link encodings: either explicit from/to endpoints or constructed steps');

/** 逐行连线图元配置（两点连线、参考线或丝带） */
export const LinkMarkSchema = strictObject({
  type: literal(PlotMark.Link),
  ...markBase,
  encodings: LinkMarkEncodingSchema,
  properties: LinkPropertiesSchema.optional(),
})
  .superRefine((mark, context) => {
    const { properties } = mark;
    const binding = mark.encodings.ribbon;
    const issue = (path: Array<string | number>, message: string) =>
      context.addIssue({ code: 'custom', path, message });

    if (properties?.kind === LinkMarkKind.Ribbon) {
      const width = properties.ribbon?.width;
      if (width === undefined && binding?.width === undefined)
        issue(['properties', 'ribbon', 'width'], 'Ribbon requires a width rule or width binding');
      if (binding !== undefined && (width?.kind === 'profile' || width?.kind === 'stops'))
        issue(['encodings', 'ribbon'], 'Ribbon width bindings cannot combine with profile or stops rules');
      if (binding?.endWidth !== undefined && width?.kind === 'fixed')
        issue(['encodings', 'ribbon', 'endWidth'], 'Ribbon endWidth binding cannot combine with fixed width');
    } else if (binding !== undefined) {
      issue(['encodings', 'ribbon'], 'Ribbon width bindings require properties.kind="ribbon"');
    }

    if ('steps' in mark.encodings) {
      if (properties !== undefined) {
        if (properties.projection !== undefined)
          issue(['properties', 'projection'], 'Explicit steps cannot use projection');
        if (properties.projectionOptions !== undefined)
          issue(['properties', 'projectionOptions'], 'Explicit steps cannot use projectionOptions');
      }
    } else if (properties !== undefined) {
      const hasMarkTarget = 'mark' in mark.encodings.from || 'mark' in mark.encodings.to;
      if (hasMarkTarget && properties.projection === ProjectionMode.Coordinate)
        issue(['properties', 'projection'], 'Mark references cannot use coordinate projection');
      if (hasMarkTarget && properties.projectionOptions !== undefined)
        issue(['properties', 'projectionOptions'], 'Mark references cannot use projectionOptions');
      if (properties.projection === ProjectionMode.Screen && properties.projectionOptions !== undefined)
        issue(['properties', 'projectionOptions'], 'Screen link projection cannot use projectionOptions');
    }
  })
  .describe('Per-row link mark (endpoint connections, explicit step paths, and centerline ribbons)');

/** 同一视图内图元实例引用目标 */
export type IRPlotMarkTarget = ZodInfer<typeof MarkTargetSchema>;

/** 端点目标，可为坐标位置编码或 Mark 实例引用 */
export type IRPlotLinkEndpoint = ZodInfer<typeof LinkEndpointSchema>;

/** 数据绑定连接步骤可引用的目标，支持绘图坐标、数据位置编码或图元实例引用 */
export type IRPlotLinkStepTarget = ZodInfer<typeof PlotLinkStepTargetSchema>;

/** 数据绑定连接步骤 IR */
export type IRPlotLinkStep = ZodInput<typeof PlotLinkStepSchema>;

/** 连线图元独立于起止端点或步骤几何的外观与丝带宽度字段编码 */
export type IRPlotLinkAppearanceEncoding = ZodInfer<typeof LinkMarkAppearanceEncodingSchema>;

/** 连接图元 IR，用于绘制两点连线、参考线、图元关联路径或中心线丝带 */
export type IRPlotLinkMark = ZodInput<typeof LinkMarkSchema>;
