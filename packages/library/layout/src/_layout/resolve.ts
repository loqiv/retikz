import type { CanonicalSpacingScale } from '@retikz/core';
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

/** 为包含可选 `key` 字段的布局项补全容器局部唯一必填 `key` */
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

/** 为缺失 `key` 的布局项按顺序补全容器内唯一有效键（默认 `item:<索引>`，冲突时追加递增数字后缀），已有 `key` 保持原样 */
export const createKeyedLayoutItems = <TItem extends { key?: string }>(
  items: ReadonlyArray<TItem> & (string extends TItem['key'] ? unknown : never),
): Array<KeyedLayoutItem<TItem>> => {
  const usedKeys = new Set(items.flatMap(item => (item.key === undefined ? [] : [item.key])));

  return items.map((item, sourceIndex) => {
    if (item.key !== undefined) return item as KeyedLayoutItem<TItem>;

    const itemKey = resolveUniqueId(`item:${sourceIndex}`, usedKeys);
    usedKeys.add(itemKey);

    return { ...item, key: itemKey };
  });
};

/** 按子项默认值补全外边距，部分指定时未覆盖的边取零 */
export const resolveLayoutItemMargin = (
  margin: IRLayoutItemBase['margin'],
  spacing?: CanonicalSpacingScale,
): BoundsInsets => resolveBoxSpacing(margin ?? DEFAULT_LAYOUT_MARGIN, 0, spacing);

/**
 * 补全布局容器的默认双轴尺寸策略、溢出策略，并将内边距展开为四边数值
 * @description 未指定轴尺寸策略时默认采用内容驱动尺寸，未指定内边距时四边默认为 `0`，未指定溢出策略时默认为可见
 * @param source 作者声明的布局容器盒模型配置
 * @param spacing 可选主题间距比例尺，供 `$spacing.*` 令牌解析
 * @returns 补全全部默认值并展开内边距后的规范化容器盒模型配置
 */
export const resolveLayoutContainerBox = (
  source: IRLayoutContainerBox,
  spacing?: CanonicalSpacingScale,
): CanonicalLayoutContainerBox => ({
  size: {
    x: source.size?.x ?? DEFAULT_LAYOUT_BOX_SIZE.x,
    y: source.size?.y ?? DEFAULT_LAYOUT_BOX_SIZE.y,
  },
  padding: resolveBoxSpacing(source.padding ?? DEFAULT_LAYOUT_PADDING, 0, spacing),
  overflow: source.overflow ?? DEFAULT_LAYOUT_OVERFLOW,
});
