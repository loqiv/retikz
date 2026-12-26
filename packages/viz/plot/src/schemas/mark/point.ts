import { BoxSpacingValueSchema, NodeLayoutSchema, NodeSchema, NodeStyleSchema } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { MarkPlacementSchema } from '../adjustment';
import { ChannelSchema, NodeEncodingSchema, PositionEncodingSchema } from '../channel';
import { markBase, MarkNodeLabelListSchema, PlotMark } from './_shared';

/** 点图元自动留白策略常量 */
export const PointAutoPaddingKind = {
  /** 按最大点半径预留统一留白 */
  MaxRadius: 'max-radius',
  /** 按实际点坐标与半径逐点计算留白 */
  PointAware: 'point-aware',
} as const;

/** 点图元自动留白策略取值 */
export type PointAutoPaddingKind = ValueOf<typeof PointAutoPaddingKind>;

/** 点图元朝向参考类型常量 */
export const MarkOrientationKind = {
  /** 使用屏幕绝对方向 */
  Screen: 'screen',
  /** 沿指定坐标角色的局部切法向定向 */
  Coordinate: 'coordinate',
} as const;

/** 点图元朝向参考类型取值 */
export type MarkOrientationKind = ValueOf<typeof MarkOrientationKind>;

/** 点图元坐标朝向对齐基准常量 */
export const MarkOrientationAlign = {
  /** 局部正向 x 对齐曲线切向 */
  Tangent: 'tangent',
  /** 局部正向 x 对齐曲线正向法向 */
  Normal: 'normal',
} as const;

/** 点图元坐标朝向对齐基准取值 */
export type MarkOrientationAlign = ValueOf<typeof MarkOrientationAlign>;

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

/** 点图元透传的 Core 节点外观与实例属性 */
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

const AutoPaddingKindSchema = zodEnum(PointAutoPaddingKind);

/** 点图元自动留白策略 */
export const PointAutoPaddingSchema = union([
  literal(false),
  AutoPaddingKindSchema,
  strictObject({
    kind: AutoPaddingKindSchema.describe('Automatic padding strategy'),
    clearance: BoxSpacingValueSchema.optional().describe('Edge clearance in drawing units; omitted means zero'),
  }),
]).describe('Automatic point padding strategy; false disables implicit contributions from this mark');

/** 点图元朝向参考（屏幕方向或坐标切法向） */
export const MarkOrientationSchema = union([
  strictObject({ kind: literal(MarkOrientationKind.Screen) }),
  strictObject({
    kind: literal(MarkOrientationKind.Coordinate),
    role: NonBlankStringSchema.describe('Coordinate role whose mapped parameter defines the local curve'),
    align: zodEnum(MarkOrientationAlign).describe('Align local positive x with the tangent or its positive normal'),
  }),
]).describe('Node orientation reference; omitted means screen orientation');

/** 点图元特有的尺寸、朝向、排布与标签属性 */
const PointPlotPropertiesSchema = strictObject({
  orientation: MarkOrientationSchema.optional(),
  autoPadding: PointAutoPaddingSchema.default(PointAutoPaddingKind.MaxRadius),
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
  displayFormat: NonBlankStringSchema.optional().describe(
    'd3-format specifier for numeric text or UTC d3-time-format specifier for temporal text',
  ),
});

/** 点图元静态属性配置 */
export const PointPropertiesSchema = strictObject({
  ...PointHostPropertiesSchema.shape,
  ...PointPlotPropertiesSchema.shape,
}).describe('Fixed point properties and construction parameters');

/** 点图元字段编码 */
export const PointMarkEncodingSchema = strictObject({
  ...NodeEncodingSchema.shape,
  position: PositionEncodingSchema.optional(),
  text: NonBlankStringSchema.optional(),
  textColor: ChannelSchema.optional(),
  size: ChannelSchema.optional(),
  shape: ChannelSchema.optional(),
  rotate: ChannelSchema.optional(),
}).describe('Point field encodings; fixed values belong to properties');

/** 点图元配置（散点、气泡或文本标记） */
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

/** 点图元 IR，用于绘制散点、符号或文本节点 */
export type IRPlotPointMark = ZodInput<typeof PointMarkSchema>;
