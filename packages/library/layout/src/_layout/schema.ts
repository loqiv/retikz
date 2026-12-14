import {
  Anchor,
  BoxSpacingValueSchema,
  CenterAnchor,
  ChildSchema,
  LayoutAlignmentGuideDimension,
  LayoutIntrinsicMode,
} from '@retikz/core';
import {
  NonBlankStringSchema,
  NonNegativeIntegerSchema,
  NonNegativeNumberSchema,
  NormalizedFractionSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import { discriminatedUnion, enum as zodEnum, literal, number, strictObject, union } from 'zod';
import type { RefinementCtx, infer as ZodInfer, input as ZodInput } from 'zod';

import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  LayoutAxisSizeKind,
  LayoutDistribution,
  LayoutItemKind,
  LayoutOverflow,
  LayoutSelfPointKind,
  LayoutSpacingKind,
} from './constants';

/** 校验布局中相邻内容之间的非负物理间距 */
export const LayoutGapSchema = NonNegativeNumberSchema.describe('Non-negative physical gap in user units.');

/** 校验行列间距配置，接受单个统一数值或分别指定 `row` 与 `column` 的对象 */
export const LayoutRowColumnGapSchema = union([
  LayoutGapSchema.describe('Uniform physical gap applied to both rows and columns.'),
  strictObject({
    row: LayoutGapSchema.describe('Physical vertical gap between adjacent rows.'),
    column: LayoutGapSchema.describe('Physical horizontal gap between adjacent columns.'),
  }).describe('Independent physical row and column gaps.'),
]).describe('Physical row and column gaps; a number applies uniformly to both axes.');

const LayoutContentAxisSizeSchema = strictObject({
  kind: literal(LayoutAxisSizeKind.Content).describe('Discriminator for intrinsic content sizing.'),
  min: NonNegativeNumberSchema.optional().describe('Optional authored minimum allocation size.'),
  max: NonNegativeNumberSchema.optional().describe('Optional authored maximum allocation size.'),
});

const LayoutFixedAxisSizeSchema = strictObject({
  kind: literal(LayoutAxisSizeKind.Fixed).describe('Discriminator for fixed allocation sizing.'),
  value: NonNegativeNumberSchema.describe('Authored fixed allocation size.'),
});

const LayoutFillAxisSizeSchema = strictObject({
  kind: literal(LayoutAxisSizeKind.Fill).describe('Discriminator for filling finite parent allocation.'),
  min: NonNegativeNumberSchema.optional().describe('Optional authored minimum allocation size.'),
  max: NonNegativeNumberSchema.optional().describe('Optional authored maximum allocation size.'),
});

/** 校验单轴的内容、固定或填充尺寸策略，并确保可选下限 `min` 不大于上限 `max` */
export const LayoutAxisSizeSchema = discriminatedUnion('kind', [
  LayoutContentAxisSizeSchema,
  LayoutFixedAxisSizeSchema,
  LayoutFillAxisSizeSchema,
])
  .refine(
    value =>
      value.kind === LayoutAxisSizeKind.Fixed ||
      value.min === undefined ||
      value.max === undefined ||
      value.min <= value.max,
    { path: ['max'], error: 'max must be greater than or equal to min.' },
  )
  .describe('Physical-axis allocation size policy for a Layout container.');

const LayoutSizeBaseSchema = strictObject({
  x: LayoutAxisSizeSchema.default({ kind: LayoutAxisSizeKind.Content }).describe('Horizontal allocation size policy.'),
  y: LayoutAxisSizeSchema.default({ kind: LayoutAxisSizeKind.Content }).describe('Vertical allocation size policy.'),
});

/** 校验水平与垂直双轴尺寸策略，省略时双轴均默认采用内容尺寸策略 */
export const LayoutSizeSchema = LayoutSizeBaseSchema.default(() => LayoutSizeBaseSchema.parse({})).describe(
  'Physical x and y allocation size policies.',
);

/** 校验容器视觉溢出策略，决定超出分配边界的内容保持可见或被裁剪 */
export const LayoutOverflowSchema = zodEnum(LayoutOverflow).describe(
  'Whether visual overflow remains visible or is clipped to the container allocation.',
);

/** 校验布局容器共用的尺寸策略、内边距与视觉溢出配置 */
export const LayoutContainerBoxSchema = strictObject({
  size: LayoutSizeSchema.describe('Container allocation size including padding.'),
  padding: BoxSpacingValueSchema.default(0).describe('Insets from allocation box to content box.'),
  overflow: LayoutOverflowSchema.default(LayoutOverflow.Visible).describe('Container visual overflow policy.'),
}).describe('Shared Box contract for Layout containers.');

/** 校验不含基线的基础子项对齐方式 */
export const LayoutAlignmentSchema = zodEnum(LayoutAlignment).describe('Item alignment without baseline variants.');

/** 校验支持首行和末行基线的子项对齐方式 */
export const LayoutAlignmentWithBaselineSchema = zodEnum(LayoutAlignmentWithBaseline).describe(
  'Item alignment including first and last baseline alignment.',
);

/** 校验沿单条物理轴分配正负剩余空间的策略 */
export const LayoutDistributionSchema = zodEnum(LayoutDistribution).describe(
  'Distribution of positive or negative free space along one physical axis.',
);

const LayoutSelfAnchorSchema = zodEnum({ ...CenterAnchor, ...Anchor }).describe(
  'Named 9-point anchor on the child slot.',
);

const LayoutSelfFractionSchema = strictObject({
  kind: literal(LayoutSelfPointKind.Fraction).describe('Discriminator for normalized slot fraction coordinates.'),
  x: NormalizedFractionSchema.describe('Normalized horizontal position on the child slot in [0, 1].'),
  y: NormalizedFractionSchema.describe('Normalized vertical position on the child slot in [0, 1].'),
}).describe('Normalized fraction point on the child slot.');

const LayoutSelfPositionSchema = strictObject({
  kind: literal(LayoutSelfPointKind.Position).describe('Discriminator for local slot coordinates.'),
  x: number().describe('Finite horizontal coordinate relative to the child slot top-left corner.'),
  y: number().describe('Finite vertical coordinate relative to the child slot top-left corner.'),
}).describe('Local position point relative to the child slot top-left corner.');

/** 校验定位槽位自身的参考支点，支持 9 宫格命名锚点、归一化比例或局部绝对坐标 */
export const LayoutSelfPointSchema = union([
  LayoutSelfAnchorSchema,
  discriminatedUnion('kind', [LayoutSelfFractionSchema, LayoutSelfPositionSchema]),
]).describe('Child slot reference point: named 9-point anchor, normalized fraction, or local slot position.');

/** 校验单子项布局容器（Flex、Grid、Overlay）共用的类型标识、可选局部键、子节点与外边距配置 */
export const LayoutItemBaseSchema = strictObject({
  kind: zodEnum([LayoutItemKind.Flex, LayoutItemKind.Grid, LayoutItemKind.Overlay]).describe(
    'Discriminator selecting the owning single-child Layout container.',
  ),
  key: NonBlankStringSchema.optional().describe('Optional container-local stable authored item identity.'),
  child: ChildSchema.describe('JSON-safe Core child laid out by the container.'),
  margin: BoxSpacingValueSchema.default(0).describe('Item margin outside the parent allocation slot.'),
}).describe('Shared JSON-safe child item contract for Layouts.');

const LayoutFixedTrackBreadthSchema = strictObject({
  kind: literal('fixed').describe('Discriminator for a fixed layout track breadth.'),
  value: NonNegativeNumberSchema.describe('Finite authored fixed track breadth.'),
}).describe('Fixed layout track breadth.');

const LayoutContentTrackBreadthSchema = strictObject({
  kind: literal('content').describe('Discriminator for an intrinsic layout track breadth.'),
  mode: zodEnum(LayoutIntrinsicMode).describe('Intrinsic contribution profile used by this breadth.'),
}).describe('Intrinsic layout track breadth.');

const LayoutFractionTrackBreadthSchema = strictObject({
  kind: literal('fraction').describe('Discriminator for a fractional layout track breadth.'),
  factor: PositiveNumberSchema.describe('Finite positive share of remaining finite axis space.'),
}).describe('Fractional layout track breadth.');

/** 校验单个轨道宽度定义，支持固定尺寸、按内容测量或按份额分配剩余空间三种模式 */
export const LayoutTrackBreadthSchema = discriminatedUnion('kind', [
  LayoutFixedTrackBreadthSchema,
  LayoutContentTrackBreadthSchema,
  LayoutFractionTrackBreadthSchema,
]).describe('Closed layout track breadth union.');

const LayoutTrackMinimumSchema = discriminatedUnion('kind', [
  LayoutFixedTrackBreadthSchema,
  LayoutContentTrackBreadthSchema,
]);

const LayoutMinmaxTrackSchema = strictObject({
  kind: literal('minmax').describe('Discriminator for bounded layout track sizing.'),
  min: LayoutTrackMinimumSchema.describe('Non-fraction lower breadth.'),
  max: LayoutTrackBreadthSchema.describe('Upper or fractional growth breadth.'),
})
  .refine(track => track.min.kind !== 'fixed' || track.max.kind !== 'fixed' || track.min.value <= track.max.value, {
    path: ['max', 'value'],
    error: 'Fixed max must be at least fixed min.',
  })
  .describe('Canonical minmax layout track size.');

/** 校验轨道尺寸定义，支持单一宽度模式或带上下限约束的 `minmax` 区间模式 */
export const LayoutTrackSizeSchema = union([LayoutTrackBreadthSchema, LayoutMinmaxTrackSchema]).describe(
  'Canonical layout track size definition.',
);

/** 校验布局编译产物中单条已求解轨道的起始坐标与最终尺寸 */
export const LayoutTrackArtifactSchema = strictObject({
  start: number().describe('Finite physical track start in container allocation coordinates.'),
  size: NonNegativeNumberSchema.describe('Finite non-negative resolved track size.'),
}).describe('Resolved layout track geometry in container allocation coordinates.');

/** 校验将子项的分配边界起点移至父容器槽位起点所需的水平和垂直平移量 */
export const LayoutArtifactTranslationSchema = strictObject({
  x: number().describe('Finite container-local horizontal translation applied to the child.'),
  y: number().describe('Finite container-local vertical translation applied to the child.'),
});

/** 校验容器局部坐标系中的有限矩形，要求原点有限且宽高非负 */
export const LayoutArtifactRectSchema = strictObject({
  x: number().describe('Finite container-local horizontal origin.'),
  y: number().describe('Finite container-local vertical origin.'),
  width: NonNegativeNumberSchema.describe('Finite non-negative rectangle width.'),
  height: NonNegativeNumberSchema.describe('Finite non-negative rectangle height.'),
}).describe('Finite rectangle in the current layout container allocation coordinate.');

/** 校验布局求解产出的单个固定间距或分布间距区域 */
export const LayoutSpacingArtifactSchema = strictObject({
  kind: zodEnum(LayoutSpacingKind).describe('Spacing semantic discriminator.'),
  axis: zodEnum(LayoutAlignmentGuideDimension).describe('Physical main axis of the spacing segment.'),
  bounds: LayoutArtifactRectSchema.describe('Spacing segment in container allocation coordinates.'),
}).describe('Resolved fixed gap or distributed free-space segment.');

/** 校验单个布局子项的标识、作者顺序、槽位边界、实际边界与平移量产物 */
export const LayoutArtifactItemBaseSchema = strictObject({
  key: NonBlankStringSchema.describe('Container-local effective item identity.'),
  sourceIndex: NonNegativeIntegerSchema.describe('Zero-based authored item order.'),
  marginBounds: LayoutArtifactRectSchema.describe('Assigned slot expanded by resolved item margins.'),
  slotBounds: LayoutArtifactRectSchema.describe('Final parent-assigned child slot without margins.'),
  allocationBounds: LayoutArtifactRectSchema.describe('Translated real child allocation bounds.'),
  visualBounds: LayoutArtifactRectSchema.describe('Translated conservative child visual bounds.'),
  translation: LayoutArtifactTranslationSchema.describe('Final translation applied before replay.'),
}).describe('Shared observable placement result for one authored layout item.');

/** 校验布局容器解析后的分配区域与内容区域几何产物 */
export const LayoutArtifactContainerSchema = strictObject({
  allocationBounds: LayoutArtifactRectSchema.describe('Resolved container allocation rectangle.'),
  contentBounds: LayoutArtifactRectSchema.describe('Container content rectangle after padding.'),
}).describe('Shared observable geometry for one resolved layout container.');

/** 布局容器单轴尺寸策略的持久化 IR 类型 */
export type IRLayoutAxisSize = ZodInput<typeof LayoutAxisSizeSchema>;

/** 布局容器双轴尺寸策略的持久化 IR 类型 */
export type IRLayoutSize = ZodInput<typeof LayoutSizeSchema>;

/** 布局容器通用盒模型配置的持久化 IR 类型 */
export type IRLayoutContainerBox = ZodInput<typeof LayoutContainerBoxSchema>;

/** 定位槽位自身参考支点的持久化 IR 类型 */
export type IRLayoutSelfPoint = ZodInput<typeof LayoutSelfPointSchema>;

/** 布局子项通用字段的持久化 IR 类型 */
export type IRLayoutItemBase = ZodInput<typeof LayoutItemBaseSchema>;

/** 容器局部坐标系下的布局产物矩形 */
export type LayoutArtifactRect = ZodInfer<typeof LayoutArtifactRectSchema>;

/** 布局产物中记录的固定间距或分布间距区域 */
export type LayoutSpacingArtifact = ZodInfer<typeof LayoutSpacingArtifactSchema>;

/** 各类布局容器子项共用的定位与边界观测产物 */
export type LayoutArtifactItemBase = ZodInfer<typeof LayoutArtifactItemBaseSchema>;

/** 各类布局容器共用的分配区域与内容区域观测产物 */
export type LayoutArtifactContainer = ZodInfer<typeof LayoutArtifactContainerSchema>;

/** 布局轨道单端宽度定义的持久化 IR 类型 */
export type IRLayoutTrackBreadth = ZodInput<typeof LayoutTrackBreadthSchema>;

/** 布局轨道尺寸定义的持久化 IR 类型 */
export type IRLayoutTrackSize = ZodInput<typeof LayoutTrackSizeSchema>;

/** 布局编译产物中单条已求解轨道的几何信息 */
export type LayoutTrackArtifact = ZodInfer<typeof LayoutTrackArtifactSchema>;

/**
 * 在 Zod 校验阶段检查容器直属子项中显式声明的 `key` 是否重复
 * @description 发现重复键时向校验上下文追加指向对应子项 `key` 字段的自定义错误
 * @param children 容器的直属子项列表
 * @param context Zod 细化校验上下文，用于记录重复键错误
 * @param layoutName 所属布局容器名称，用于拼装错误提示信息
 */
export const refineUniqueLayoutItemKeys = (
  children: ReadonlyArray<{ key?: string }>,
  context: RefinementCtx,
  layoutName: string,
): void => {
  const seen = new Set<string>();
  children.forEach((item, index) => {
    if (item.key !== undefined && seen.has(item.key)) {
      context.addIssue({
        code: 'custom',
        path: ['children', index, 'key'],
        message: `Duplicate ${layoutName} item key '${item.key}'.`,
      });
    }

    if (item.key !== undefined) seen.add(item.key);
  });
};
