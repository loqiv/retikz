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
import { array, discriminatedUnion, literal, number, strictObject, string, union, enum as zodEnum } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { CoordinateConnection, PolarInterpolation } from '../coordinate';
import { ChannelSchema, PathEncodingSchema, PositionEncodingSchema } from '../encoding';
import { markBase, MarkPathLabelListSchema, PathSharedHostPropertiesSchema, PlotMark } from './_shared';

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
  displayFormat: NonBlankStringSchema.optional(),
});

const PlotRibbonLabelsSchema = union([
  string(),
  PlotRibbonLabelSchema,
  array(union([string(), PlotRibbonLabelSchema])).min(1),
]);

/** 连接路径的中心线带状选项；宽度也可由通道提供 */
export const PlotLinkRibbonSchema = CenterlineRibbonPathOptionsSchema.omit({ mode: true, label: true })
  .partial()
  .describe('Centerline ribbon options for LinkMark; width may also be supplied by encodings.ribbon');

/** 极坐标连接图元专属的连接插值覆盖 */
export const LinkPolarPropertiesSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar2D connection-space override; omit to inherit the resolved coordinate interpolation'),
}).describe('Polar2D-only link options; rejected under non-polar2D coordinates');

/** 校验描边连接主形态的固定外观、装饰、连接、极坐标与标签属性 */
export const StrokeLinkPropertiesSchema = strictObject({
  kind: literal(LinkMarkKind.Stroke).optional().describe('Link geometry kind discriminator; omitted means stroke'),
  ...PathSharedHostPropertiesSchema.shape,
  ...PathDecorationSchema.omit({ label: true }).shape,
  ...PathGeometrySchema.pick({ cornerRadius: true }).shape,
  connection: zodEnum(CoordinateConnection)
    .optional()
    .describe(
      'Coordinate interpolation for coordinate endpoints; straight connection when an endpoint references a mark',
    ),
  polar: LinkPolarPropertiesSchema.optional(),
  label: MarkPathLabelListSchema.optional().describe('Host labels attached to the stroke link'),
}).describe('Fixed stroke link properties and construction rules');

/** 校验丝带连接主形态的固定外观、宽度选项、连接、极坐标与标签属性 */
export const RibbonLinkPropertiesSchema = strictObject({
  kind: literal(LinkMarkKind.Ribbon).describe('Link geometry kind discriminator: centerline ribbon geometry'),
  ...PathSharedHostPropertiesSchema.shape,
  ribbon: PlotLinkRibbonSchema.optional(),
  connection: zodEnum(CoordinateConnection)
    .optional()
    .describe(
      'Coordinate interpolation for coordinate endpoints; straight connection when an endpoint references a mark',
    ),
  polar: LinkPolarPropertiesSchema.optional(),
  label: PlotRibbonLabelsSchema.optional().describe('Host labels attached to the ribbon centerline'),
}).describe('Fixed ribbon link properties and construction rules');

/** 校验描边连接或丝带连接的固定属性，两类主形态按 `kind` 互斥判别 */
export const LinkPropertiesSchema = discriminatedUnion('kind', [
  StrokeLinkPropertiesSchema,
  RibbonLinkPropertiesSchema,
]).describe('Fixed link properties and construction rules (stroke or ribbon)');

/** 校验当前结果行的身份字段或固定身份 */
export const MarkKeySchema = union([
  strictObject({ field: NonBlankStringSchema }),
  strictObject({ value: union([NonBlankStringSchema, number()]) }),
]).describe('Identity field in the current row or constant target identity value');

/** 校验同一视图内的 Mark 实例目标 */
export const MarkTargetSchema = strictObject({
  mark: NonBlankStringSchema.describe('Explicit target mark id in the current plot view'),
  key: MarkKeySchema.describe('Target identity value or field in the current connection row'),
  anchor: NodeTargetSchema.shape.anchor,
  offset: NodeTargetSchema.shape.offset,
  boundary: NodeTargetSchema.shape.boundary,
}).describe('Addressable mark instance target in the same plot view');

/** 校验坐标输入或 Mark 实例引用 */
export const LinkEndpointSchema = union([PositionEncodingSchema, MarkTargetSchema]).describe(
  'Link endpoint: coordinate position encoding or addressable mark instance target',
);

/** 校验绘图空间目标、数据位置或图元实例引用 */
export const PlotLinkStepTargetSchema = union([TargetSchema, PositionEncodingSchema, MarkTargetSchema]).describe(
  'Link step target: drawing-space target, data position encoding, or mark instance reference',
);

/** 校验只接受绝对笛卡尔坐标或数据投影的控制点 */
export const PlotLinkStepControlSchema = union([PositionSchema, PositionEncodingSchema]).describe(
  'Link step Bezier control point: absolute drawing position or data position encoding',
);

/** 校验单轴步骤可消费的局部坐标或实例目标 */
export const PlotLinkStepAxisTargetSchema = union([
  AxisLineTargetSchema,
  PositionEncodingSchema,
  MarkTargetSchema,
]).describe('Link axis-line step target: local axis target, data position encoding, or mark reference');

/** 校验沿用 Core 构造约束的数据绑定连接步骤 */
export const PlotLinkStepSchema = createPathStepSchema(
  PlotLinkStepTargetSchema,
  PlotLinkStepControlSchema,
  PlotLinkStepAxisTargetSchema,
).describe('Link construction after data position projection, with Core geometry parameters');

/** LinkMark 外观绑定，附加中心线带宽通道 */
export const LinkMarkAppearanceEncodingSchema = strictObject({
  ...PathEncodingSchema.shape,
  ribbon: strictObject({ width: ChannelSchema.optional(), endWidth: ChannelSchema.optional() })
    .optional()
    .describe('Ribbon widths in drawing units after optional channel scaling'),
}).describe('Shared appearance and ribbon width encodings for LinkMark');

/** 校验逐行完整端点或显式构造步骤的连接编码，两种几何输入天然互斥 */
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

/** 校验逐行独立连接、构造路径或中心线丝带图元 */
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

    if ('steps' in mark.encodings && properties !== undefined) {
      if (properties.connection !== undefined)
        issue(['properties', 'connection'], 'Explicit steps cannot use connection');
      if (properties.polar !== undefined) issue(['properties', 'polar'], 'Explicit steps cannot use polar');
    }
  })
  .describe('Per-row link mark (endpoint connections, explicit step paths, and centerline ribbons)');

/** 连接图元极坐标专属属性配置 */
export type IRPlotLinkPolarProperties = ZodInfer<typeof LinkPolarPropertiesSchema>;

/** 同一视图内图元实例引用目标 */
export type IRPlotMarkTarget = ZodInfer<typeof MarkTargetSchema>;

/** 端点目标，可为坐标位置编码或 Mark 实例引用 */
export type IRPlotLinkEndpoint = ZodInfer<typeof LinkEndpointSchema>;

/** 数据绑定连接步骤可引用的目标，支持绘图坐标、数据位置编码或图元实例引用 */
export type IRPlotLinkStepTarget = ZodInfer<typeof PlotLinkStepTargetSchema>;

/** 数据绑定连接步骤 IR */
export type IRPlotLinkStep = ZodInfer<typeof PlotLinkStepSchema>;

/** 使用连接简写（`way` / `children`）时可与几何独立提供的连接外观编码 */
export type IRPlotLinkAppearanceEncoding = ZodInfer<typeof LinkMarkAppearanceEncodingSchema>;

/** 连接图元 IR，用于绘制两点连线、参考线、图元关联路径或中心线丝带 */
export type IRPlotLinkMark = ZodInput<typeof LinkMarkSchema>;
