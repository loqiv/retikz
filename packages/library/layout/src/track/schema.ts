import { BoxSpacingValueSchema, ChildSchema, CompositeBaseSchema } from '@retikz/core';
import type { IRChild } from '@retikz/core';
import { NonBlankStringSchema, NonNegativeIntegerSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, enum as zodEnum, literal, null as zodNull, number, strictObject, union } from 'zod';
import type { infer as ZodInfer, RefinementCtx, input as ZodInput } from 'zod';

import {
  LAYOUT_MAX_TRACKS_PER_AXIS,
  LAYOUT_NAMESPACE,
  LayoutAlignment,
  LayoutAlignmentSchema,
  LayoutAlignmentWithBaselineSchema,
  LayoutArtifactContainerSchema,
  LayoutArtifactRectSchema,
  LayoutContainerBoxSchema,
  LayoutDistribution,
  LayoutDistributionSchema,
  LayoutGapSchema,
  LayoutItemKind,
  LayoutRowColumnGapSchema,
  LayoutSpacingArtifactSchema,
  LayoutTrackArtifactSchema,
  LayoutTrackSizeSchema,
  refineUniqueLayoutItemKeys,
} from '../_layout';

/** 轨道流布局容器的条目排布方向 */
export const TrackLayoutDirection = {
  /** 条目从上到下按列排布，超限时向右侧折列 */
  Vertical: 'vertical',
  /** 条目从左到右按行排布，超限时向下方折行 */
  Horizontal: 'horizontal',
} as const;

/** 轨道流布局容器主轴超限时的折列或折行策略 */
export const TrackLayoutWrap = {
  /** 不折列或不折行，所有条目保持在单条物理列或单条物理行内 */
  NoWrap: 'nowrap',
  /** 主轴空间不足时按整条不可拆分地折至下一列或下一行 */
  Wrap: 'wrap',
} as const;

/** 轨道流布局内容驱动槽轨道的宽度对齐作用域 */
export const TrackLayoutTrackScope = {
  /** 全容器内所有条目的同号内容轨道统一按全局最宽对齐 */
  Uniform: 'uniform',
  /** 垂直模式下各列独立按本列最宽对齐；水平模式下各条目按自身内容宽排布 */
  PerLine: 'per-line',
} as const;

/** 轨道流布局主排布方向取值 */
export type TrackLayoutDirection = ValueOf<typeof TrackLayoutDirection>;

/** 轨道流布局折行/折列策略取值 */
export type TrackLayoutWrap = ValueOf<typeof TrackLayoutWrap>;

/** 轨道流布局轨道对齐作用域取值 */
export type TrackLayoutTrackScope = ValueOf<typeof TrackLayoutTrackScope>;

const TrackLayoutTrackObjectSchema = strictObject({
  size: LayoutTrackSizeSchema.optional().describe('Optional slot track size policy overriding the slot default.'),
  justify: LayoutAlignmentSchema.optional().describe('Optional horizontal alignment within this slot track.'),
}).describe('TrackLayout slot track definition with optional size and horizontal alignment.');

/** 校验轨道流布局单槽轨道定义，接受纯轨道尺寸简写或包含可选 `size` 与 `justify` 的对象 */
export const TrackLayoutTrackSchema = union([LayoutTrackSizeSchema, TrackLayoutTrackObjectSchema]).describe(
  'Slot track definition for TrackLayout.',
);

const TrackLayoutWrappedSlotSchema = strictObject({
  child: ChildSchema.nullable().describe('JSON-safe Core child or null for an explicit empty slot.'),
  justify: LayoutAlignmentSchema.optional().describe('Optional per-slot horizontal alignment override.'),
}).describe('TrackLayout slot wrapper with optional horizontal alignment override.');

/** 校验轨道流布局条目中的单个槽位，支持直接子图形、`null` 空槽或带水平对齐覆写的包装对象 */
export const TrackLayoutSlotSchema = union([ChildSchema, zodNull(), TrackLayoutWrappedSlotSchema]).describe(
  'Single ordered slot within a TrackLayout item.',
);

/** 判断已校验槽位是否包含非空子图形 */
const hasSlotChild = (slot: ZodInfer<typeof TrackLayoutSlotSchema>): boolean =>
  slot !== null && ('type' in slot || slot.child !== null);

/** 校验轨道流布局的多槽条目配置，要求至少包含一个槽位且至少包含一个非空子图形 */
export const TrackLayoutItemSchema = strictObject({
  kind: literal(LayoutItemKind.Track).describe('Discriminator for an item owned by TrackLayout.'),
  key: NonBlankStringSchema.optional().describe('Optional container-local stable authored item identity.'),
  slots: array(TrackLayoutSlotSchema)
    .min(1)
    .max(LAYOUT_MAX_TRACKS_PER_AXIS)
    .describe('Ordered slots laid out horizontally within the item.'),
  margin: BoxSpacingValueSchema.default(0).describe('Item margin outside the outer bounds of all item slots.'),
  alignSelf: LayoutAlignmentWithBaselineSchema.optional().describe(
    'Optional vertical alignment override for slots within this item.',
  ),
})
  .refine(item => item.slots.some(hasSlotChild), {
    path: ['slots'],
    error: 'TrackLayout item must contain at least one non-null slot child.',
  })
  .describe('Sparse JSON-safe multi-slot item owned by TrackLayout.');

const TrackLayoutBaseSchema = CompositeBaseSchema.extend({
  ...LayoutContainerBoxSchema.shape,
  namespace: literal(LAYOUT_NAMESPACE).describe('Composite namespace for Layout capabilities.'),
  type: literal('trackLayout').describe('Composite type for deterministic multi-slot track flow layout.'),
  direction: zodEnum(TrackLayoutDirection)
    .default(TrackLayoutDirection.Vertical)
    .describe('Primary item flow direction.'),
  wrap: zodEnum(TrackLayoutWrap)
    .default(TrackLayoutWrap.NoWrap)
    .describe('Whether whole items wrap to new columns or rows when constrained.'),
  trackScope: zodEnum(TrackLayoutTrackScope)
    .default(TrackLayoutTrackScope.Uniform)
    .describe('Scope across which content-driven slot tracks synchronize width.'),
  tracks: array(TrackLayoutTrackSchema)
    .max(LAYOUT_MAX_TRACKS_PER_AXIS)
    .default([])
    .describe('Optional ordered slot track definitions; slot 0 defaults to natural content and slots >= 1 to 1fr.'),
  slotGap: LayoutGapSchema.default(0).describe('Physical horizontal gap between adjacent slots inside one item.'),
  gap: LayoutRowColumnGapSchema.default(0).describe(
    'Physical row and column gaps between items and wrapped lines; a number applies to both axes.',
  ),
  alignItems: LayoutAlignmentWithBaselineSchema.default(LayoutAlignment.Start).describe(
    'Default vertical alignment of slots within each item.',
  ),
  justifyContent: LayoutDistributionSchema.default(LayoutDistribution.Start).describe(
    'Horizontal distribution of remaining free space in container content coordinates.',
  ),
  alignContent: LayoutDistributionSchema.default(LayoutDistribution.Start).describe(
    'Vertical distribution of remaining free space in container content coordinates.',
  ),
  children: array(TrackLayoutItemSchema).default([]).describe('Authored multi-slot track items in paint order.'),
});

type InputTrackLayoutRefinement = ZodInfer<typeof TrackLayoutBaseSchema>;

/** 校验轨道流容器内显式子项键的唯一性 */
const refineTrackLayout = (layout: InputTrackLayoutRefinement, context: RefinementCtx): void => {
  refineUniqueLayoutItemKeys(layout.children, context, 'TrackLayout');
};

/** 校验轨道流布局容器的完整持久化 IR 配置 */
export const TrackLayoutSchema = TrackLayoutBaseSchema.superRefine(refineTrackLayout).describe(
  'Sparse JSON-safe Layout TrackLayout composite.',
);

const TrackLayoutArtifactTranslationSchema = strictObject({
  x: number().describe('Finite container-local horizontal translation applied to the slot child.'),
  y: number().describe('Finite container-local vertical translation applied to the slot child.'),
});

/** 校验轨道流编译产物中单个非空槽位的定位与边界信息 */
export const TrackLayoutArtifactSlotSchema = strictObject({
  slotIndex: NonNegativeIntegerSchema.describe('Zero-based slot index within the authored item.'),
  trackIndex: NonNegativeIntegerSchema.describe('Zero-based resolved track index assigned to this slot.'),
  slotBounds: LayoutArtifactRectSchema.describe(
    'Final parent-assigned slot rectangle in container allocation coordinates.',
  ),
  allocationBounds: LayoutArtifactRectSchema.describe('Translated real child allocation bounds.'),
  visualBounds: LayoutArtifactRectSchema.describe('Translated conservative child visual bounds.'),
  translation: TrackLayoutArtifactTranslationSchema.describe('Final translation applied before replay.'),
}).describe('Resolved placement artifact for one non-empty TrackLayout slot.');

/** 校验轨道流编译产物中单个多槽条目的定位、外边距与全部槽位结果 */
export const TrackLayoutArtifactItemSchema = strictObject({
  key: NonBlankStringSchema.describe('Container-local effective item identity.'),
  sourceIndex: NonNegativeIntegerSchema.describe('Zero-based authored item order.'),
  lineIndex: NonNegativeIntegerSchema.describe('Zero-based physical column or row line index.'),
  marginBounds: LayoutArtifactRectSchema.describe('Outer item bounds expanded by resolved item margins.'),
  itemBounds: LayoutArtifactRectSchema.describe('Outer bounds covering the item slots without margins.'),
  slots: array(TrackLayoutArtifactSlotSchema.nullable()).describe(
    'Resolved slot placements matching authored item slot length; empty slots are null.',
  ),
}).describe('Resolved placement artifact for one authored TrackLayout item.');

/** 校验轨道流编译产物中单条物理列或物理行的边界、成员索引与已求解轨道 */
export const TrackLayoutArtifactLineSchema = strictObject({
  index: NonNegativeIntegerSchema.describe('Zero-based physical line index.'),
  bounds: LayoutArtifactRectSchema.describe('Physical line bounds in container allocation coordinates.'),
  itemIndexes: array(NonNegativeIntegerSchema).describe('Zero-based authored item indexes belonging to this line.'),
  tracks: array(LayoutTrackArtifactSchema).describe('Resolved slot tracks in container allocation x coordinates.'),
}).describe('Resolved physical line artifact in TrackLayout.');

/** 校验轨道流布局编译产物的完整结构 */
export const TrackLayoutArtifactSchema = strictObject({
  kind: literal(LayoutItemKind.Track).describe('Discriminator for a TrackLayout artifact payload.'),
  container: LayoutArtifactContainerSchema.describe('Resolved container geometry.'),
  items: array(TrackLayoutArtifactItemSchema).describe('Items in authored source order.'),
  lines: array(TrackLayoutArtifactLineSchema).describe('Resolved physical lines in layout order.'),
  spacing: array(LayoutSpacingArtifactSchema).describe('Resolved fixed gaps and distributed free-space segments.'),
}).describe('Canonical JSON-safe TrackLayout compile artifact payload.');

/** 轨道流单槽轨道定义的持久化 IR 输入类型 */
export type IRTrackLayoutTrack = ZodInput<typeof TrackLayoutTrackSchema>;

/** 轨道流单槽内容的持久化 IR 输入类型 */
export type IRTrackLayoutSlot =
  | IRChild
  | null
  | {
      /** 槽位内的 Core 子图形节点；为 `null` 时表示显式空槽占位 */
      child: IRChild | null;
      /** 可选的单槽水平对齐覆写 */
      justify?: LayoutAlignment;
    };

/** 轨道流多槽条目的持久化 IR 输入类型 */
export type IRTrackLayoutItem = Omit<ZodInput<typeof TrackLayoutItemSchema>, 'slots'> & {
  /** 条目内按从左到右排列的槽位列表 */
  slots: Array<IRTrackLayoutSlot>;
};

/** 轨道流布局容器的完整持久化 IR 输入类型 */
export type IRTrackLayout = Omit<ZodInput<typeof TrackLayoutSchema>, 'children'> & {
  /**
   * 作者声明的直属轨道流条目，按绘制顺序排列
   * @default []
   */
  children?: Array<IRTrackLayoutItem>;
};

/** 轨道流编译产物中单个非空槽位的定位观测数据 */
export type TrackLayoutArtifactSlot = ZodInfer<typeof TrackLayoutArtifactSlotSchema>;

/** 轨道流编译产物中单个条目的定位与槽位观测数据 */
export type TrackLayoutArtifactItem = ZodInfer<typeof TrackLayoutArtifactItemSchema>;

/** 轨道流编译产物中单条物理行或物理列的观测数据 */
export type TrackLayoutArtifactLine = ZodInfer<typeof TrackLayoutArtifactLineSchema>;

/** 轨道流布局编译产物的完整观测数据 */
export type TrackLayoutArtifact = ZodInfer<typeof TrackLayoutArtifactSchema>;
