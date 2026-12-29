import { strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { NodeLabelConfigSchema } from '../node/label';
import { NodeSchema } from '../node/node';
import { ArrowDetailSchema } from '../path/arrow';
import { PathLabelSchema } from '../path/label';
import { PathMarkPlacementSchema } from '../path/mark';
import { PathBaseSchema, PathGeometrySchema, PathTransformSchema } from '../path/path';
import { CascadingGraphicStyleSchema } from '../style/graphic';
import { CssColorSchema, PositionDistanceSchema } from '../style/primitives';

/** 定位默认配置（供 Node、Coordinate 与 Scope 方向平移共用） */
export const PositionDefaultSchema = strictObject({
  distance: PositionDistanceSchema.optional().describe(
    'Default center-to-center distance for directional positioning ({ direction, of }) on nodes, coordinates, and scopes.',
  ),
}).describe('Default configuration applied to positioning across nodes, coordinates, and scopes.');

/** 节点标签默认样式配置 */
export const NodeLabelDefaultSchema = NodeLabelConfigSchema.safeExtend({
  color: CssColorSchema.optional().describe('Master color for node labels; textColor falls back to it.'),
});

/** 路径与步骤标签默认样式配置 */
export const PathLabelDefaultSchema = PathLabelSchema.omit({ text: true }).extend({
  color: CssColorSchema.optional().describe('Master color for path and step labels; textColor falls back to it.'),
});

/** 路径沿线标记默认配置（不含必填 position） */
export const PathMarkDefaultSchema = PathMarkPlacementSchema.omit({ position: true }).describe(
  'Defaults for existing along-path marks (path.marks), including mark style and placement (positionMode, positionGeometry, rotate); does not affect endpoint arrows or create missing marks.',
);

/** 节点默认配置 */
export const NodeDefaultSchema = strictObject(NodeSchema.shape)
  .pick({
    shape: true,
    boundary: true,
    rotate: true,
    scale: true,
    style: true,
    layout: true,
  })
  .extend({
    label: NodeLabelDefaultSchema.optional().describe('Defaults for existing node labels; does not create labels.'),
  });

/** 路径默认配置 */
export const PathDefaultSchema = strictObject({
  style: PathBaseSchema.shape.style,
  cornerRadius: PathGeometrySchema.shape.cornerRadius,
  ...PathTransformSchema.shape,
  label: PathLabelDefaultSchema.optional().describe('Defaults for existing path and step labels.'),
  arrow: ArrowDetailSchema.optional().describe(
    'Defaults for existing endpoint arrows (arrow.start / arrow.end) only; does not affect path.marks or create missing arrows.',
  ),
  mark: PathMarkDefaultSchema.optional(),
});

/** 通用图元默认样式契约（供 `IRTheme.defaults` 与 `IRScope.defaults` 共用） */
export const StyleDefaultsSchema = strictObject({
  style: CascadingGraphicStyleSchema.optional().describe('Shared graphic defaults inherited by nodes and paths.'),
  position: PositionDefaultSchema.optional().describe(
    'Default positioning configuration inherited by nodes, coordinates, and scopes.',
  ),
  node: NodeDefaultSchema.optional().describe(
    'Default configuration applied to nodes. Independent from the path channel.',
  ),
  path: PathDefaultSchema.optional().describe(
    'Default configuration applied to path-like drawables. Includes label, arrow, and mark defaults.',
  ),
}).describe('Element default styles shared by scene theme defaults and scope defaults.');

/** 定位默认配置 */
export type IRPositionDefault = ZodInfer<typeof PositionDefaultSchema>;

/** 节点主体、布局与已有标签的默认配置 */
export type IRNodeDefault = ZodInfer<typeof NodeDefaultSchema>;

/** 路径主体、几何及已有标签、端点箭头和沿线标记的默认配置 */
export type IRPathDefault = ZodInfer<typeof PathDefaultSchema>;

/** 节点已有标签的默认配置 */
export type IRNodeLabelDefault = ZodInfer<typeof NodeLabelDefaultSchema>;

/** 路径与步骤已有标签的默认配置 */
export type IRPathLabelDefault = ZodInfer<typeof PathLabelDefaultSchema>;

/** 路径已有沿线标记的默认配置 */
export type IRPathMarkDefault = ZodInfer<typeof PathMarkDefaultSchema>;

/** 通用图元默认样式配置 */
export type IRStyleDefaults = ZodInfer<typeof StyleDefaultsSchema>;
