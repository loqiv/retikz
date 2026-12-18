import type { BoundsInsets } from '@retikz/math';

import type { CanonicalLayoutContainerBox, IRLayoutContainerBox } from '../_layout';
import { resolveLayoutContainerBox, resolveLayoutItemMargin } from '../_layout';
import { FlexLayoutItemSchema, FlexLayoutSchema } from './schema';
import type { IRFlexLayout, IRFlexLayoutItem } from './schema';

const DEFAULT_FLEX_DIRECTION = FlexLayoutSchema.shape.direction.parse(undefined);
const DEFAULT_FLEX_WRAP = FlexLayoutSchema.shape.wrap.parse(undefined);
const DEFAULT_FLEX_GAP = FlexLayoutSchema.shape.gap.parse(undefined);
const DEFAULT_FLEX_JUSTIFY_CONTENT = FlexLayoutSchema.shape.justifyContent.parse(undefined);
const DEFAULT_FLEX_ALIGN_ITEMS = FlexLayoutSchema.shape.alignItems.parse(undefined);
const DEFAULT_FLEX_ALIGN_CONTENT = FlexLayoutSchema.shape.alignContent.parse(undefined);
const DEFAULT_FLEX_ITEM_BASIS = FlexLayoutItemSchema.shape.basis.parse(undefined);
const DEFAULT_FLEX_ITEM_GROW = FlexLayoutItemSchema.shape.grow.parse(undefined);
const DEFAULT_FLEX_ITEM_SHRINK = FlexLayoutItemSchema.shape.shrink.parse(undefined);

/** 已补全默认弹性参数并展开四边外边距的 Flex 子项配置 */
export type CanonicalFlexLayoutItem = Omit<IRFlexLayoutItem, 'basis' | 'grow' | 'shrink' | 'margin'> &
  Required<Pick<IRFlexLayoutItem, 'basis' | 'grow' | 'shrink'>> & {
    /** 已展开为四边数值的子项外边距 */
    margin: BoundsInsets;
  };

/** 供 Flex 布局求解管线使用的完整规范化容器配置 */
export type CanonicalFlexLayout = Omit<IRFlexLayout, keyof IRLayoutContainerBox | 'children' | 'gap'> &
  CanonicalLayoutContainerBox &
  Required<Pick<IRFlexLayout, 'direction' | 'wrap' | 'justifyContent' | 'alignItems' | 'alignContent'>> & {
    /** 已展开为独立行列数值的间距配置 */
    gap: Exclude<NonNullable<IRFlexLayout['gap']>, number>;
    /** 按原始输入顺序排列的已规范化 Flex 子项列表 */
    children: Array<CanonicalFlexLayoutItem>;
  };

/** Flex 数值分组求解器接收的容器盒模型配置 */
export type FlexBox = Pick<
  IRFlexLayout,
  'direction' | 'wrap' | 'gap' | 'alignItems' | 'alignContent' | 'justifyContent' | 'size' | 'padding'
>;

/** 已规范化且不含子项 IR 的 Flex 分组配置 */
export type FlexGroup = CanonicalLayoutContainerBox &
  Required<Pick<IRFlexLayout, 'direction' | 'wrap' | 'justifyContent' | 'alignItems' | 'alignContent'>> & {
    /** 已展开为独立行列数值的间距配置 */
    gap: Exclude<NonNullable<IRFlexLayout['gap']>, number>;
    /** 不含子项 IR 的已规范化 Flex 子项配置列表 */
    children: Array<Omit<CanonicalFlexLayoutItem, 'child'>>;
  };

/** 只保留求解需要的配置，防止数值事实留住子项回调 */
export const resolveFlexGroup = (source: FlexBox, items: ReadonlyArray<Omit<IRFlexLayoutItem, 'child'>>): FlexGroup => {
  const gap = source.gap ?? DEFAULT_FLEX_GAP;
  return {
    ...resolveLayoutContainerBox(source),
    direction: source.direction ?? DEFAULT_FLEX_DIRECTION,
    wrap: source.wrap ?? DEFAULT_FLEX_WRAP,
    gap: typeof gap === 'number' ? { column: gap, row: gap } : gap,
    justifyContent: source.justifyContent ?? DEFAULT_FLEX_JUSTIFY_CONTENT,
    alignItems: source.alignItems ?? DEFAULT_FLEX_ALIGN_ITEMS,
    alignContent: source.alignContent ?? DEFAULT_FLEX_ALIGN_CONTENT,
    children: items.map((item): Omit<CanonicalFlexLayoutItem, 'child'> => ({
      key: item.key,
      kind: item.kind,
      alignSelf: item.alignSelf,
      min: item.min,
      max: item.max,
      margin: resolveLayoutItemMargin(item.margin),
      basis: item.basis ?? DEFAULT_FLEX_ITEM_BASIS,
      grow: item.grow ?? DEFAULT_FLEX_ITEM_GROW,
      shrink: item.shrink ?? DEFAULT_FLEX_ITEM_SHRINK,
    })),
  };
};

/** 解析含作者子项的完整容器，分配算法与数值入口共用 */
export const resolveFlexLayout = (source: IRFlexLayout): CanonicalFlexLayout => {
  const children = source.children ?? [];
  const group = resolveFlexGroup(source, children);
  return { ...source, ...group, children: group.children.map((config, index) => ({ ...children[index], ...config })) };
};
