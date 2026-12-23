import { NodeLayoutSchema, NodeSchema, NodeStyleSchema } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import { enum as zodEnum, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { CoordinateConnection, PolarInterpolation } from '../coordinate';
import { ChannelSchema, NodeEncodingSchema, Position2DEncodingSchema, PositionInputSchema } from '../encoding';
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

/** 极坐标区间图元专属的插值、扇区缝隙与径向外拉配置 */
export const IntervalPolarPropertiesSchema = strictObject({
  interpolation: zodEnum(PolarInterpolation)
    .optional()
    .describe('Polar2D cell-boundary override; omit to inherit the resolved coordinate interpolation'),
  padAngle: NonNegativeNumberSchema.optional().describe(
    'Angular gap in degrees applied to polar cells; each cell shrinks by half this angle on both sides before sector or chord-contour projection',
  ),
  pull: NonNegativeNumberSchema.optional().describe(
    'Static radial offset in user units for polar cells; moves the local projection center along the final mid angle before sector or chord-contour projection',
  ),
}).describe('Polar2D-only interval geometry options; rejected under non-polar2D coordinates');

/** Plot 区间图元特有的连接方式、极坐标专属配置与标签配置 */
const IntervalPlotPropertiesSchema = strictObject({
  connection: zodEnum(CoordinateConnection).default(CoordinateConnection.Coordinate),
  polar: IntervalPolarPropertiesSchema.optional(),
  label: MarkNodeLabelListSchema.optional().describe(
    'Node-host label: lowered onto each datum Node.label (core border-relative placement)',
  ),
});

/** 校验区间标记的静态外观、连接方式、极坐标专属配置与标签配置 */
export const IntervalPropertiesSchema = strictObject({
  ...IntervalHostPropertiesSchema.shape,
  ...IntervalPlotPropertiesSchema.shape,
}).describe('Fixed interval appearance, connection, polar options, and labels');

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

/** 校验数据区间的位置、分组、边界与极坐标通道编码 */
export const IntervalMarkEncodingSchema = NodeEncodingSchema.extend({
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
  polar: strictObject({
    pull: ChannelSchema.optional().describe('Polar2D radial pull offset channel in user units'),
  })
    .optional()
    .describe('Polar2D-only interval channel encodings; rejected under non-polar2D coordinates'),
});

/** 校验按坐标角色区间生成的数据图元 */
export const IntervalMarkSchema = strictObject({
  type: literal(PlotMark.Interval),
  ...markBase,
  encodings: IntervalMarkEncodingSchema.optional(),
  properties: IntervalPropertiesSchema.optional(),
}).describe('Data interval mark');

/** 区间图元极坐标专属属性配置 */
export type IRPlotIntervalPolarProperties = ZodInfer<typeof IntervalPolarPropertiesSchema>;

/** 区间图元单个坐标角色的边界特化编码 */
export type IRPlotIntervalBoundEncoding = ZodInfer<typeof IntervalBoundEncodingSchema>;

type IntervalMarkParsed = ZodInfer<typeof IntervalMarkSchema>;

/** 区间图元 IR，用于绘制柱状图、直方图、热力图、径向柱或饼环图 */
export type IRPlotIntervalMark = Omit<IntervalMarkParsed, 'contributeToDomain' | 'properties'> & {
  /** 是否把数据空间位置纳入比例尺自动定义域推导，默认 `true` */
  contributeToDomain?: boolean;
  /** 固定区间外观、连接方式、极坐标专属配置与标签配置 */
  properties?: Omit<NonNullable<IntervalMarkParsed['properties']>, 'connection'> & {
    /** 相邻点连接模式，省略时默认 `'coordinate'` */
    connection?: CoordinateConnection;
  };
};
