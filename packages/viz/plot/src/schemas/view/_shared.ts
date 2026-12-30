import { BoxSpacingValueSchema } from '@retikz/core';
import { ScalarValueSchema } from '@retikz/data';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, enum as zodEnum, record, strictObject, union } from 'zod';

/** 多视图组合中的比例尺策略模式 */
export const ViewScalePolicy = {
  /** 匹配的坐标视图复用同一个比例尺身份和定义域 */
  Shared: 'shared',
  /** 每个坐标视图使用自己的局部数据定义域 */
  Independent: 'independent',
} as const;

/** 多视图组合中的比例尺策略取值 */
export type ViewScalePolicy = ValueOf<typeof ViewScalePolicy>;

/** 多视图组合中的坐标轴输出策略 */
export const ViewAxisPolicy = {
  /** 在坐标轴绑定的坐标视图上绘制 */
  Local: 'local',
  /** 在可收敛的多视图结构中只绘制外侧轴 */
  Outer: 'outer',
  /** 不输出该角色的坐标轴 */
  None: 'none',
} as const;

/** 多视图组合中的坐标轴输出策略取值 */
export type ViewAxisPolicy = ValueOf<typeof ViewAxisPolicy>;

/** 多视图组合中的网格投放策略 */
export const ViewGridPolicy = {
  /** 只把网格线投放到坐标轴绑定的坐标视图 */
  Local: 'local',
  /** 把网格线投放到多视图结构选中的所有坐标视图 */
  All: 'all',
  /** 不为该角色做默认网格投放 */
  None: 'none',
} as const;

/** 多视图组合中的网格投放策略取值 */
export type ViewGridPolicy = ValueOf<typeof ViewGridPolicy>;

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
  Track: 'track',
} as const;

/** 坐标排列结构类型取值 */
export type CoordinateArrangementKind = ValueOf<typeof CoordinateArrangementKind>;

/** 分面分区标量值 */
export const PlotPartitionScalarSchema = ScalarValueSchema.describe(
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

/** 多视图面板、轨道与坐标轴间距配置 */
export const ViewSpacingSchema = strictObject({
  panelGap: NonNegativeNumberSchema.optional().describe('Gap between generated facet panels in user units'),
  trackGap: NonNegativeNumberSchema.optional().describe('Gap between tracks in a track arrangement in user units'),
  axisGap: NonNegativeNumberSchema.optional().describe('Outward gap between axes that share the same side or edge'),
  labelGap: NonNegativeNumberSchema.optional().describe(
    'Gap between panel, track, or axis title labels and their related plot area',
  ),
  padding: BoxSpacingValueSchema.optional().describe('Optional outer padding applied to multi-view frame calculation'),
}).describe('Plot multi-view spacing configuration');

/** 多视图比例尺、坐标轴与网格共享策略 */
export const ViewPolicySchema = strictObject({
  scale: record(NonBlankStringSchema, zodEnum(ViewScalePolicy))
    .optional()
    .describe('Per-coordinate-role scale sharing policy'),
  axis: record(NonBlankStringSchema, zodEnum(ViewAxisPolicy))
    .optional()
    .describe('Per-coordinate-role axis rendering policy'),
  grid: record(NonBlankStringSchema, zodEnum(ViewGridPolicy))
    .optional()
    .describe('Per-coordinate-role default grid projection policy'),
}).describe('View-level scale, axis, and grid policy');

/** 多视图目标选择器（视图、分面或轨道） */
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

/** 返回分面排列暴露给图元与坐标轴绑定的稳定坐标视图标识 */
export const formatFacetViewId = (arrangement: { id: string; view?: string }): string =>
  arrangement.view ?? arrangement.id;

/** 格式化共享轨道中单条轨道的稳定坐标视图标识 */
export const formatTrackViewId = (
  arrangement: { id: string; viewIdTemplate?: string },
  track: { id: string; view?: string },
): string =>
  track.view ??
  (arrangement.viewIdTemplate ?? '{arrangement}.track.{track}')
    .replaceAll('{arrangement}', arrangement.id)
    .replaceAll('{track}', track.id);
