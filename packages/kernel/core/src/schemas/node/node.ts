import type { ValueOf } from '@retikz/foundation';
import {
  NonNegativeNumberSchema,
  PositiveNumberSchema,
  NonBlankStringSchema,
  JsonObjectSchema,
} from '@retikz/foundation';
import { strictObject, union, boolean, literal, array, number, string } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { AtPositionSchema, OffsetPositionSchema, PolarPositionSchema, PositionSchema } from '../position/position';
import { AnchorPositionSchema, BetweenPositionSchema } from '../position/target';
import { ElementAnimationTrackSchema } from '../scene/animation';
import { ElementParticipationSchema } from '../scene/participation';
import {
  GraphicStrokeSchema,
  GraphicColorSchema,
  GraphicFillSchema,
  GraphicOpacitySchema,
  GraphicEffectsSchema,
} from '../style/graphic';
import { PathFillRuleSchema, SpacingScalarSchema } from '../style/primitives';
import { TextVisualSchema, TextLayoutSchema, TextBlockSchema } from '../text/text';
import { ClassValueSchema } from '../theme/class';
import { BoundarySchema } from './boundary';
import { NodeLabelSchema } from './label';
import { ShapeValueSchema } from './shape';

/** Node 文字颜色的宿主专用关键字 */
export const NodeTextColor = {
  /** 根据静态不透明 fill 自动选择黑色或白色 */
  Contrast: 'contrast',
} as const;

export type NodeTextColor = ValueOf<typeof NodeTextColor>;

/** 按边、轴或统一值指定的盒间距 */
export const BoxSpacingSchema = strictObject({
  default: SpacingScalarSchema.optional(),
  x: SpacingScalarSchema.optional(),
  y: SpacingScalarSchema.optional(),
  left: SpacingScalarSchema.optional(),
  right: SpacingScalarSchema.optional(),
  top: SpacingScalarSchema.optional(),
  bottom: SpacingScalarSchema.optional(),
}).describe('Each side uses its own value, then x (left/right) or y (top/bottom), then default.');

/** 统一或分方向的盒间距值 */
export const BoxSpacingValueSchema = union([
  SpacingScalarSchema.describe('Applies the same spacing (user units or $spacing.* token) to all four sides.'),
  BoxSpacingSchema,
]);

/** 按轴或统一倍率指定的缩放配置 */
export const AxisScaleSchema = strictObject({
  default: PositiveNumberSchema.optional(),
  x: PositiveNumberSchema.optional(),
  y: PositiveNumberSchema.optional(),
}).describe('Each axis uses its own scale factor, falling back to default.');

/** 宽、高或统一尺寸配置 */
export const BoxSizeSchema = strictObject({
  default: NonNegativeNumberSchema.optional(),
  width: NonNegativeNumberSchema.optional(),
  height: NonNegativeNumberSchema.optional(),
}).describe('Width and height each fall back to default when omitted.');

/** 节点坐标与相对定位方式 */
const NodePositionSchema = union([
  PositionSchema,
  PolarPositionSchema,
  AtPositionSchema,
  OffsetPositionSchema,
  BetweenPositionSchema,
  AnchorPositionSchema,
]);

/** 节点边框描边与虚线样式 */
export const NodeStrokeSchema = strictObject({
  ...GraphicStrokeSchema.shape,
  strokeWidth: GraphicStrokeSchema.shape.strokeWidth.describe(
    'Stroke width in user units or theme stroke token ($stroke.thin|normal|thick). Defaults to $stroke.normal via theme.defaults.',
  ),
  dashPattern: GraphicStrokeSchema.shape.dashPattern.describe(
    'Dash lengths in user units. Overrides both presets; if both are enabled, dashed wins over dotted.',
  ),
  dashed: boolean().optional(),
  dotted: boolean().optional(),
}).describe('Node border stroke styles.');

/** 节点视觉样式配置 */
export const NodeStyleSchema = strictObject({
  ...GraphicColorSchema.shape,
  color: GraphicColorSchema.shape.color.describe(
    'Master color anchor for [0, 1] numeric tint weights on fill/stroke/textColor (e.g. fill: 0.12, stroke: 1); built-in node defaults already set fill, stroke, and textColor so setting color alone does not recolor them.',
  ),
  ...GraphicFillSchema.shape,
  fillRule: PathFillRuleSchema.optional().describe(
    'Fill rule for path-based node shapes. Rectangles and ellipses ignore it.',
  ),
  ...NodeStrokeSchema.shape,
  ...GraphicOpacitySchema.shape,
  ...GraphicEffectsSchema.shape,
  ...TextVisualSchema.shape,
}).describe('Node visual overrides; fields independently override inherited defaults.');

/** 节点尺寸、间距与文本布局 */
export const NodeLayoutSchema = strictObject({
  ...TextLayoutSchema.shape,
  width: PositiveNumberSchema.optional().describe(
    'Exact unscaled visible border width in user units. Excludes margin and must not be smaller than the effective minimum width.',
  ),
  minimumSize: union([NonNegativeNumberSchema.describe('Sets the same minimum for width and height.'), BoxSizeSchema])
    .optional()
    .describe("Lower bound on the node's visible border size, in user units."),
  padding: BoxSpacingValueSchema.optional().describe('Inner spacing from content to border.'),
  margin: BoxSpacingValueSchema.optional().describe('Outer offset around the connection boundary.'),
});

/** 节点配置 */
export const NodeSchema = strictObject({
  class: ClassValueSchema.optional(),
  key: string().optional().describe('Sibling identity for reconciliation, defaulting to the string index.'),
  type: literal('node'),
  id: NonBlankStringSchema.optional().describe('Unique ID for referencing this node.'),
  aliasIds: array(NonBlankStringSchema)
    .optional()
    .describe('Aliases for the same node. They require id and must differ from it and from each other.'),
  shape: ShapeValueSchema.optional().describe(
    'Defaults to rounded rectangle with cornerRadius $radius.md via theme.defaults.',
  ),
  boundary: BoundarySchema.optional().describe(
    'Default connection surface; individual path endpoints can override it.',
  ),
  meta: JsonObjectSchema.optional().describe('Copied unchanged to Scene primitives; does not affect compilation.'),
  animations: array(ElementAnimationTrackSchema)
    .optional()
    .describe('Carried into Scene primitives without affecting layout. Not inherited across scopes.'),
  position: NodePositionSchema.default([0, 0]).describe(
    'Position of the node center in the current local coordinate system.',
  ),
  rotate: number().optional().describe('Rotation in degrees around the node center; positive is visually clockwise.'),
  text: TextBlockSchema.optional().describe('Text inside the node.'),
  scale: union([PositiveNumberSchema.describe('Scales both axes equally.'), AxisScaleSchema])
    .optional()
    .describe('Scales the node and its path attachment positions.'),
  label: union([NodeLabelSchema, array(NodeLabelSchema)])
    .optional()
    .describe('Border annotations. Set text layout and styling on each label itself.'),
  zIndex: number().int().optional().describe('Higher values draw above siblings; ties keep source order.'),
  style: NodeStyleSchema.optional(),
  layout: NodeLayoutSchema.optional(),
  ...ElementParticipationSchema.shape,
})
  .superRefine((node, context) => {
    if (node.aliasIds === undefined) return;
    if (node.id === undefined) {
      context.addIssue({ code: 'custom', path: ['aliasIds'], message: 'Node aliases require a primary id.' });
      return;
    }

    const ids = new Set([node.id]);
    node.aliasIds.forEach((id, index) => {
      if (ids.has(id))
        context.addIssue({ code: 'custom', path: ['aliasIds', index], message: `Duplicate Node id '${id}'.` });
      ids.add(id);
    });
  })
  .describe('A positioned shape with optional interior text; paths can connect to its boundary.');

/** CSS-like 四边 spacing 对象，供 Node padding / margin 复用 */
export type IRBoxSpacing = ZodInfer<typeof BoxSpacingSchema>;

/** 轴向缩放对象，供 Node scale 复用 */
export type IRAxisScale = ZodInfer<typeof AxisScaleSchema>;

/** 宽高尺寸对象，供 Node minimumSize 复用 */
export type IRBoxSize = ZodInfer<typeof BoxSizeSchema>;

/** 节点：可定位的形状容器（矩形/圆/椭圆/菱形）+ 可选文本标签 */
export type IRNode = ZodInput<typeof NodeSchema>;

export type IRNodeStyle = ZodInfer<typeof NodeStyleSchema>;

export type IRNodeLayout = ZodInfer<typeof NodeLayoutSchema>;
