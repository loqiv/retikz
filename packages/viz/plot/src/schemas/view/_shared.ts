import { BoxSpacingSchema } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, enum as zodEnum, null as zodNull, number, record, strictObject, string, union } from 'zod';

/** 多视图组合中的比例尺解析模式 */
export const ViewScaleResolve = {
  /** 匹配的坐标视图复用同一个比例尺身份和定义域 */
  Shared: 'shared',
  /** 每个坐标视图使用自己的局部数据定义域 */
  Independent: 'independent',
} as const;

/** 多视图组合中的比例尺解析模式取值 */
export type ViewScaleResolve = ValueOf<typeof ViewScaleResolve>;

/** 多视图组合中的坐标轴输出模式 */
export const ViewAxisResolve = {
  /** 在坐标轴绑定的坐标视图上绘制 */
  Local: 'local',
  /** 在可收敛的多视图结构中只绘制外侧轴 */
  Outer: 'outer',
  /** 不输出该角色的坐标轴 */
  None: 'none',
} as const;

/** 多视图组合中的坐标轴输出模式取值 */
export type ViewAxisResolve = ValueOf<typeof ViewAxisResolve>;

/** 多视图组合中的网格投放模式 */
export const ViewGridResolve = {
  /** 只把网格线投放到坐标轴绑定的坐标视图 */
  Local: 'local',
  /** 把网格线投放到多视图结构选中的所有坐标视图 */
  All: 'all',
  /** 不为该角色做默认网格投放 */
  None: 'none',
} as const;

/** 多视图组合中的网格投放模式取值 */
export type ViewGridResolve = ValueOf<typeof ViewGridResolve>;

/** 坐标视图在多视图结构中的放置方式 */
export const CoordinateViewPlacementKind = {
  /** 占据根 plot area */
  Root: 'root',
  /** 占据 arrangement 的命名 slot */
  Slot: 'slot',
  /** 叠加到另一个坐标视图 */
  Overlay: 'overlay',
} as const;

/** 坐标视图放置方式取值 */
export type CoordinateViewPlacementKind = ValueOf<typeof CoordinateViewPlacementKind>;

/** 坐标排列结构类型 */
export const CoordinateArrangementKind = {
  /** 数据驱动的分面面板 */
  Facet: 'facet',
  /** 共享坐标的轨道组合 */
  Tracks: 'tracks',
} as const;

/** 坐标排列结构类型取值 */
export type CoordinateArrangementKind = ValueOf<typeof CoordinateArrangementKind>;

/** 校验分区顺序、分面身份与目标选择器共用的有限 JSON 标量 */
export const PlotPartitionScalarSchema = union([string(), number(), boolean(), zodNull()]).describe(
  'Finite JSON scalar used by Plot partition ordering, facet panel identity, and view target selectors',
);

const FacetTargetValueOrTupleSchema = union([
  PlotPartitionScalarSchema,
  array(PlotPartitionScalarSchema).min(1),
]).describe('Facet value or value tuple matched by a view target selector');

const FacetTargetSelectorSchema = strictObject({
  arrangement: NonBlankStringSchema.optional().describe('Facet arrangement id to match; omit to match any facet'),
  row: FacetTargetValueOrTupleSchema.optional().describe('Facet row value to match; omit to match any row value'),
  column: FacetTargetValueOrTupleSchema.optional().describe(
    'Facet column value to match; omit to match any column value',
  ),
}).describe('Facet panel selector used by a view target');

const TrackTargetSelectorSchema = strictObject({
  arrangement: NonBlankStringSchema.optional().describe('Track arrangement id to match; omit to match any track group'),
  id: union([NonBlankStringSchema, array(NonBlankStringSchema).min(1)])
    .optional()
    .describe('Track id or ids to match; omit to match any track'),
}).describe('Track arrangement selector used by a view target');

/** 校验多视图边框周围的可选四边内边距 */
export const BoxPaddingSchema = BoxSpacingSchema.pick({
  top: true,
  right: true,
  bottom: true,
  left: true,
}).describe('Optional per-side padding around a plot view frame');

/** 校验多视图中面板、轨道、坐标轴、标签及外缘间距 */
export const ViewSpacingSchema = strictObject({
  panelGap: NonNegativeNumberSchema.optional().describe('Gap between generated facet panels in user units'),
  trackGap: NonNegativeNumberSchema.optional().describe('Gap between tracks in a track arrangement in user units'),
  axisGap: NonNegativeNumberSchema.optional().describe('Outward gap between axes that share the same side or edge'),
  labelGap: NonNegativeNumberSchema.optional().describe(
    'Gap between panel, track, or axis title labels and their related plot area',
  ),
  padding: BoxPaddingSchema.optional().describe('Optional outer padding applied to multi-view frame calculation'),
}).describe('Plot multi-view spacing configuration');

/** 校验多视图层级的比例尺、坐标轴与网格解析策略 */
export const ViewResolveSchema = strictObject({
  scale: record(NonBlankStringSchema, zodEnum(ViewScaleResolve))
    .optional()
    .describe('Per-coordinate-role scale resolution mode'),
  axis: record(NonBlankStringSchema, zodEnum(ViewAxisResolve))
    .optional()
    .describe('Per-coordinate-role axis rendering mode'),
  grid: record(NonBlankStringSchema, zodEnum(ViewGridResolve))
    .optional()
    .describe('Per-coordinate-role default grid projection mode'),
}).describe('View-level scale, axis, and grid resolution policy');

/** 校验投影目标中的坐标视图、分面或共享轨道选择 */
export const ViewTargetSelectorSchema = strictObject({
  view: union([NonBlankStringSchema, array(NonBlankStringSchema).min(1)])
    .optional()
    .describe('Coordinate view id or ids to match'),
  facet: FacetTargetSelectorSchema.optional().describe('Facet panel target selector'),
  track: TrackTargetSelectorSchema.optional().describe('Track arrangement target selector'),
})
  .refine(
    selector => selector.view !== undefined || selector.facet !== undefined || selector.track !== undefined,
    'view target selector requires view, facet, or track',
  )
  .describe('Target selector for coordinate views, facet panels, and shared tracks');

/** 分面分区顺序与面板身份使用的有限 JSON 标量 */
export type PlotPartitionScalar = ZodInfer<typeof PlotPartitionScalarSchema>;
