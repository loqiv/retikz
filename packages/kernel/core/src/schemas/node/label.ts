import type { ValueOf } from '@retikz/foundation';
import { NormalizedFractionSchema } from '@retikz/foundation';
import { strictObject, enum as zodEnum, union, number, boolean } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { Anchor, Side } from '../../shared';
import { GraphicEffectsSchema, GraphicStrokeSchema } from '../style/graphic';
import { OpacitySchema, SpacingScalarSchema } from '../style/primitives';
import { buildLabelVisualStyleShape } from '../text/label';
import { TextAlignSchema, TextBlockSchema } from '../text/text';

/** 节点标签相对节点的位置关键字 */
export const NodeLabelPosition = {
  ...Anchor,
  Center: 'center',
} as const;

export type NodeLabelPosition = ValueOf<typeof NodeLabelPosition>;

/** 节点标签放置在节点边界内侧或外侧 */
export const NodeLabelPlacement = {
  Outside: 'outside',
  Inside: 'inside',
} as const;

export type NodeLabelPlacement = ValueOf<typeof NodeLabelPlacement>;

/** 节点边上归一化标签位置 */
export const NodeLabelSidePositionSchema = strictObject({
  side: zodEnum(Side),
  fraction: NormalizedFractionSchema.optional().describe(
    'Increases left to right on horizontal sides and top to bottom on vertical sides. Defaults to 0.5.',
  ),
}).describe('Attaches the label to a point along one side of a shape that supports edge points.');

/** 节点外侧标签引线样式 */
export const NodeLabelPinSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  ...GraphicEffectsSchema.shape,
  opacity: OpacitySchema.optional().describe('Overrides the effective label opacity; omitted values inherit it.'),
}).describe('Leader line style overrides for an outside node label.');

/** 不含文本内容的节点标签配置 */
export const NodeLabelConfigSchema = strictObject({
  ...buildLabelVisualStyleShape({
    textColor: 'Label text color; falls back to the effective node textColor ($color.foreground.primary by default).',
    opacity: 'Overrides the node opacity; omitted values inherit it.',
    font: 'Unspecified font fields inherit from the node.',
  }),
  align: TextAlignSchema.optional().describe('Aligns the label along the attachment tangent. Defaults to middle.'),
  position: union([zodEnum(NodeLabelPosition), number().describe('Angle in degrees.'), NodeLabelSidePositionSchema])
    .optional()
    .describe('Defaults to top. At center, placement, distance, and align have no effect on label placement.'),
  placement: zodEnum(NodeLabelPlacement)
    .optional()
    .describe('Side of the node border: outside or inside. Defaults to outside.'),
  distance: SpacingScalarSchema.optional().describe(
    'Gap from node border to rotated label visual box (number or $spacing.*). Defaults to $spacing.lg (12).',
  ),
  rotate: union([
    zodEnum(['none', 'radial', 'tangent']),
    number().describe('Degrees clockwise in node-local coordinates.'),
  ])
    .optional()
    .describe('Rotates the label about its center. Radial follows the outward direction; tangent adds 90°.'),
  keepUpright: boolean().optional().describe('Flips the label by 180° if its rotation would leave it upside down.'),
  pin: union([boolean(), NodeLabelPinSchema])
    .optional()
    .describe(
      'Draws a leader line with true or a style object. Only takes effect when placement is outside; ignored when placement is inside.',
    ),
}).describe('Node label configuration without text content.');

/** 节点边界标签配置 */
export const NodeLabelSchema = NodeLabelConfigSchema.safeExtend({ text: TextBlockSchema }).describe(
  "Adds a label separate from the node's main text, without affecting the node's size.",
);

export type IRNodeLabelSidePosition = ZodInfer<typeof NodeLabelSidePositionSchema>;

/** Node label IR 类型 */
export type IRNodeLabel = ZodInfer<typeof NodeLabelSchema>;
