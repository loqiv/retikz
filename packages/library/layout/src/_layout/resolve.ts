import { resolveBoxSpacing } from '@retikz/core';
import type { WithRequiredProperties } from '@retikz/foundation';
import { resolveUniqueId } from '@retikz/foundation';
import type { BoundsInsets } from '@retikz/math';

import { LayoutContainerBoxSchema, LayoutItemBaseSchema } from './schema';
import type { IRLayoutAxisSize, IRLayoutContainerBox, IRLayoutItemBase } from './schema';

const DEFAULT_LAYOUT_MARGIN = LayoutItemBaseSchema.shape.margin.parse(undefined);
const DEFAULT_LAYOUT_BOX_SIZE = LayoutContainerBoxSchema.shape.size.parse(undefined);
const DEFAULT_LAYOUT_PADDING = LayoutContainerBoxSchema.shape.padding.parse(undefined);
const DEFAULT_LAYOUT_OVERFLOW = LayoutContainerBoxSchema.shape.overflow.parse(undefined);

/**
 * 具备容器局部唯一有效键的布局项类型
 * @template TItem 包含可选 `key` 字段的原始布局项类型
 */
export type KeyedLayoutItem<TItem extends { key?: string }> = WithRequiredProperties<TItem, 'key'>;

/** 补全默认策略并展开四边内边距后的规范化布局容器盒模型配置 */
export type CanonicalLayoutContainerBox = Required<Omit<IRLayoutContainerBox, 'size' | 'padding'>> & {
  /** 已补齐两个轴的容器尺寸策略 */
  size: {
    /** 水平轴容器尺寸策略 */
    x: IRLayoutAxisSize;
    /** 垂直轴容器尺寸策略 */
    y: IRLayoutAxisSize;
  };
  /** 已展开为四边数值的容器内边距 */
  padding: BoundsInsets;
};

/**
 * 为缺失作者键的布局项补全确定且在容器内唯一的有效键
 * @description 已指定 `key` 的项保持原样；未指定时默认使用 `item:<索引>`，若与现有键冲突则依次追加递增数字后缀直到唯一
 * @template TItem 原始布局项类型，其 `key` 须能接受任意自动生成的字符串
 * @param items 待补全有效键的原始布局项列表
 * @returns 与输入顺序一致、每项均带有唯一 `key` 的布局项数组
 */
export const createEffectiveLayoutItems = <TItem extends { key?: string }>(
  items: ReadonlyArray<TItem> & (string extends TItem['key'] ? unknown : never),
): Array<KeyedLayoutItem<TItem>> => {
  const usedKeys = new Set(items.flatMap(item => (item.key === undefined ? [] : [item.key])));

  return items.map((item, sourceIndex) => {
    if (item.key !== undefined) return item as KeyedLayoutItem<TItem>;

    const effectiveKey = resolveUniqueId(`item:${sourceIndex}`, usedKeys);
    usedKeys.add(effectiveKey);

    return { ...item, key: effectiveKey };
  });
};

/** 按子项默认值补全外边距，部分指定时未覆盖的边取零 */
export const resolveLayoutItemMargin = (margin: IRLayoutItemBase['margin']): BoundsInsets =>
  resolveBoxSpacing(margin ?? DEFAULT_LAYOUT_MARGIN, 0);

/**
 * 补全布局容器的默认双轴尺寸策略、溢出策略，并将内边距展开为四边数值
 * @description 未指定轴尺寸策略时默认采用内容驱动尺寸，未指定内边距时四边默认为 `0`，未指定溢出策略时默认为可见
 * @param source 作者声明的布局容器盒模型配置
 * @returns 补全全部默认值并展开内边距后的规范化容器盒模型配置
 */
export const resolveLayoutContainerBox = (source: IRLayoutContainerBox): CanonicalLayoutContainerBox => ({
  size: {
    x: source.size?.x ?? DEFAULT_LAYOUT_BOX_SIZE.x,
    y: source.size?.y ?? DEFAULT_LAYOUT_BOX_SIZE.y,
  },
  padding: resolveBoxSpacing(source.padding ?? DEFAULT_LAYOUT_PADDING, 0),
  overflow: source.overflow ?? DEFAULT_LAYOUT_OVERFLOW,
});
