import { NodeLayoutSchema, NodeSchema, NodeStyleSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { NodeEncodingSchema, Position2DEncodingSchema, PositionBindingSchema } from '../channel';
import { PlotCellProjectionOptionsSchema, ProjectionMode } from '../coordinate';
import { markBase, MarkNodeLabelListSchema, PlotMark } from './_shared';

const { boundary, animations, rotate, scale, zIndex, paintOnly, pointerEvents } = NodeSchema.shape;

/** 区间图元透传的 Core 节点外观与实例属性 */
const IntervalHostPropertiesSchema = strictObject({
  ...NodeStyleSchema.omit({ textColor: true, font: true }).shape,
  ...NodeLayoutSchema.pick({ padding: true, margin: true }).shape,
  boundary,
  animations,
  rotate,
  scale,
  zIndex,
  paintOnly,
  pointerEvents,
});

/** 区间图元特有的投影模式、投影选项、圆角与标签属性 */
const IntervalPlotPropertiesSchema = strictObject({
  projection: zodEnum(ProjectionMode)
    .default(ProjectionMode.Coordinate)
    .describe('Geometry projection mode: coordinate-space cell deformation (default) or screen-space straight corners'),
  projectionOptions: PlotCellProjectionOptionsSchema.optional(),
  cornerRadius: NonNegativeNumberSchema.optional().describe(
    'Corner radius for interval bars, sectors, and projected cells in user units',
  ),
  label: MarkNodeLabelListSchema.optional().describe(
    'Node-host label: lowered onto each datum Node.label (core border-relative placement)',
  ),
});

/** 区间图元静态属性配置 */
export const IntervalPropertiesSchema = strictObject({
  ...IntervalHostPropertiesSchema.shape,
  ...IntervalPlotPropertiesSchema.shape,
}).describe('Fixed interval appearance, projection mode, coordinate projection options, and labels');

/** 单个坐标角色的区间边界或分组子带编码 */
export const IntervalBoundEncodingSchema = union([
  strictObject({
    from: PositionBindingSchema.describe(
      'Interval start endpoint (field, constant value, or coordinate range fraction)',
    ),
    to: PositionBindingSchema.describe('Interval end endpoint (field, constant value, or coordinate range fraction)'),
  }).describe(
    'Explicit [from, to] interval bounds (histogram bin, stacked bar, variable-width bar from stack transform, non-zero baseline, reference band, pie angle, or full-range fraction start->end)',
  ),
  strictObject({
    group: NonBlankStringSchema.describe('Sub-group field used to split the category band into side-by-side sub-bands'),
  }).describe('Grouped dodge sub-bands within the role category band'),
]).describe('Single-role interval bound encoding: explicit [from, to] endpoints or grouped band dodge');

/** 区间图元字段编码 */
export const IntervalMarkEncodingSchema = strictObject({
  ...NodeEncodingSchema.shape,
  position: Position2DEncodingSchema.omit({ z: true }).partial().optional(),
  series: NonBlankStringSchema.optional(),
  bounds: strictObject({
    x: IntervalBoundEncodingSchema.optional(),
    y: IntervalBoundEncodingSchema.optional(),
  })
    .optional()
    .describe(
      'Optional per-role interval bound overrides; omit to infer band on discrete scales or 0-to-value span on continuous scales from position',
    ),
});

/** 区间图元配置（柱状图、直方图、热力图、饼环图等） */
export const IntervalMarkSchema = strictObject({
  type: literal(PlotMark.Interval),
  ...markBase,
  encodings: IntervalMarkEncodingSchema.optional(),
  properties: IntervalPropertiesSchema.optional(),
}).describe('Data interval mark');

/** 区间图元单个坐标角色的边界特化编码 */
export type IRPlotIntervalBoundEncoding = ZodInfer<typeof IntervalBoundEncodingSchema>;

/** 区间图元 IR，用于绘制柱状图、直方图、热力图、径向柱或饼环图 */
export type IRPlotIntervalMark = ZodInput<typeof IntervalMarkSchema>;
