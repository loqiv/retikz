import { BoxSpacingValueSchema, NodeLayoutSchema, NodeSchema, NodeStyleSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { ChannelSchema, NodeEncodingSchema, PositionEncodingSchema } from '../encoding';
import { MarkPlacementSchema } from '../placement';
import { markBase, MarkNodeLabelListSchema, PlotMark } from './_shared';

const {
  shape: nodeShape,
  boundary,
  animations,
  rotate,
  text,
  cornerRadius,
  scale,
  zIndex,
  paintOnly,
  pointerEvents,
} = NodeSchema.shape;

/** 透传自 Core Node 宿主的静态外观、布局与实例属性 */
const PointHostPropertiesSchema = strictObject({
  ...NodeStyleSchema.shape,
  ...NodeLayoutSchema.shape,
  shape: nodeShape.describe("Constant core Node shape name for glyph points. Defaults to 'circle'."),
  boundary,
  animations,
  rotate,
  text,
  cornerRadius,
  scale,
  zIndex,
  paintOnly,
  pointerEvents,
});

const AutoPaddingKindSchema = zodEnum(['max-radius', 'point-aware']);

/** 点及关系端点的自动留白策略；false 关闭当前图元的隐式贡献 */
export const PointAutoPaddingSchema = union([
  literal(false),
  AutoPaddingKindSchema,
  strictObject({
    kind: AutoPaddingKindSchema.describe('Automatic padding strategy'),
    clearance: BoxSpacingValueSchema.optional().describe('Edge clearance in drawing units; omitted means zero'),
  }),
]).describe('Automatic point padding strategy; false disables implicit contributions from this mark');

/** 校验节点相对屏幕或坐标角色的方向意图 */
export const MarkOrientationSchema = union([
  strictObject({ kind: literal('screen') }),
  strictObject({
    kind: literal('coordinate'),
    role: NonBlankStringSchema.describe('Coordinate role whose mapped parameter defines the local curve'),
    align: zodEnum(['tangent', 'normal']).describe('Align local positive x with the tangent or its positive normal'),
  }),
]).describe('Node orientation reference; omitted means screen orientation');

/** Plot 点图元特有的几何尺寸、朝向、防重叠排布与标签配置 */
const PointPlotPropertiesSchema = strictObject({
  orientation: MarkOrientationSchema.optional(),
  autoPadding: PointAutoPaddingSchema.default('max-radius'),
  size: NonNegativeNumberSchema.optional().describe(
    'Constant final glyph radius in drawing units; overrides minimumSize for glyph points',
  ),
  dx: number()
    .optional()
    .describe(
      'Fine-tuning horizontal offset (user units) from the projected anchor; positive = right. Applies to both symbol points (included in automatic padding) and text nodes; prefer label position/distance for attached labels. Default 0',
    ),
  dy: number()
    .optional()
    .describe(
      'Fine-tuning vertical offset (user units) from the projected anchor; positive = screen-down. Applies to both symbol points (included in automatic padding) and text nodes. Default 0',
    ),
  placement: MarkPlacementSchema.optional().describe(
    'Position adjustments applied after position scale mapping and before mark geometry',
  ),
  label: MarkNodeLabelListSchema.optional().describe(
    'Node-host label: lowered onto each datum Node.label (core border-relative placement)',
  ),
  displayFormat: NonBlankStringSchema.optional(),
});

/** 校验逐记录生成点图形或文本节点的点标记 */
export const PointPropertiesSchema = strictObject({
  ...PointHostPropertiesSchema.shape,
  ...PointPlotPropertiesSchema.shape,
}).describe('Fixed point properties and construction parameters');

/** 校验点的位置、内容及节点外观字段编码 */
export const PointMarkEncodingSchema = NodeEncodingSchema.extend({
  position: PositionEncodingSchema.optional(),
  text: NonBlankStringSchema.optional(),
  textColor: ChannelSchema.optional(),
  size: ChannelSchema.optional(),
  shape: ChannelSchema.optional(),
  rotate: ChannelSchema.optional(),
}).describe('Point field encodings; fixed values belong to properties');

/** 校验逐记录点的身份、字段编码与固定属性 */
export const PointMarkSchema = strictObject({
  type: literal(PlotMark.Point),
  ...markBase,
  encodings: PointMarkEncodingSchema,
  properties: PointPropertiesSchema.optional(),
}).describe('Data point mark');

/** 点图元的自动留白策略配置，设为 `false` 可关闭隐式留白贡献 */
export type IRPlotPointAutoPadding = ZodInfer<typeof PointAutoPaddingSchema>;

/** 节点相对屏幕或坐标角色的方向对齐配置 */
export type IRPlotMarkOrientation = ZodInfer<typeof MarkOrientationSchema>;

/** 点图元的位置、文本与节点外观字段编码 */
export type IRPlotPointMarkEncoding = ZodInfer<typeof PointMarkEncodingSchema>;

type PointMarkParsed = ZodInfer<typeof PointMarkSchema>;

/** 点图元 IR，用于绘制散点、符号或文本节点 */
export type IRPlotPointMark = Omit<PointMarkParsed, 'contributeToDomain' | 'properties'> & {
  /** 是否把数据空间位置纳入比例尺自动定义域推导，默认 `true` */
  contributeToDomain?: boolean;
  /** 固定点属性与构造参数 */
  properties?: Omit<NonNullable<PointMarkParsed['properties']>, 'autoPadding'> & {
    /** 自动留白策略，省略时等价于 `'max-radius'` */
    autoPadding?: IRPlotPointAutoPadding;
  };
};
