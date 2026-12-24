import { NodeLayoutSchema, NodeSchema, NodeStyleSchema } from '@retikz/core';
import { NonBlankStringSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { CoordinateConnection, PlotCellProjectionSchema } from '../coordinate';
import { NodeEncodingSchema, Position2DEncodingSchema, PositionInputSchema } from '../encoding';
import { markBase, MarkNodeLabelListSchema, PlotMark } from './_shared';

const { boundary, animations, rotate, cornerRadius, scale, zIndex, paintOnly, pointerEvents } = NodeSchema.shape;

/** 透传自 Core Node 宿主的静态外观、盒间距与实例属性（不含由单元几何决定的形状尺寸与内部正文） */
const IntervalHostPropertiesSchema = strictObject({
  ...NodeStyleSchema.omit({ textColor: true, font: true }).shape,
  ...NodeLayoutSchema.pick({ padding: true, margin: true }).shape,
  boundary,
  animations,
  rotate,
  cornerRadius,
  scale,
  zIndex,
  paintOnly,
  pointerEvents,
});

/** Plot 区间图元特有的连接方式、坐标系投影覆盖与标签配置 */
const IntervalPlotPropertiesSchema = strictObject({
  connection: zodEnum(CoordinateConnection).default(CoordinateConnection.Coordinate),
  projection: PlotCellProjectionSchema.optional(),
  label: MarkNodeLabelListSchema.optional().describe(
    'Node-host label: lowered onto each datum Node.label (core border-relative placement)',
  ),
});

/** 校验区间标记的静态外观、连接方式、坐标系投影覆盖与标签配置 */
export const IntervalPropertiesSchema = strictObject({
  ...IntervalHostPropertiesSchema.shape,
  ...IntervalPlotPropertiesSchema.shape,
}).describe('Fixed interval appearance, connection, coordinate projection overrides, and labels');

/** 校验单个坐标角色的区间特化编码：显式起止边界（from/to）或分类槽内分组子带（group），二者互斥 */
export const IntervalBoundEncodingSchema = union([
  strictObject({
    from: PositionInputSchema.describe('Interval start endpoint (field, constant value, or coordinate range edge)'),
    to: PositionInputSchema.describe('Interval end endpoint (field, constant value, or coordinate range edge)'),
  }).describe(
    'Explicit [from, to] interval bounds (histogram bin, stacked bar, variable-width bar from stack transform, non-zero baseline, reference band, pie angle, or full-range edge start->end)',
  ),
  strictObject({
    group: NonBlankStringSchema.describe('Sub-group field used to split the category band into side-by-side sub-bands'),
  }).describe('Grouped dodge sub-bands within the role category band'),
]).describe('Single-role interval bound encoding: explicit [from, to] endpoints or grouped band dodge');

/** 校验数据区间的位置、分组与边界通道编码 */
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

/** 校验按坐标角色区间生成的数据图元 */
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
