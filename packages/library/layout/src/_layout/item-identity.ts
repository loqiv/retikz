import type { WithRequiredProperties } from '@retikz/foundation';

/**
 * 具备容器局部唯一有效键的布局项类型
 * @template TItem 包含可选 `key` 字段的原始布局项类型
 */
export type KeyedLayoutItem<TItem extends { key?: string }> = WithRequiredProperties<TItem, 'key'>;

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

    const baseKey = `item:${sourceIndex}`;
    let effectiveKey = baseKey;
    let suffix = 1;

    while (usedKeys.has(effectiveKey)) {
      effectiveKey = `${baseKey}:${suffix}`;
      suffix += 1;
    }

    usedKeys.add(effectiveKey);

    return { ...item, key: effectiveKey };
  });
};
