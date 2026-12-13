import type { MeasuredLayoutChild, PairedFlowItem } from '@retikz/layout';

import type { IRLegendItem } from '../schema';

/** 已完成样本与标签尺寸测量的离散图例项 */
export type MeasuredLegendItem = Readonly<{
  /** 该图例项的原始声明配置 */
  authored: IRLegendItem;
  /** 该图例项在原始列表中的零基索引 */
  sourceIndex: number;
  /** 视觉样本的最小与自然尺寸测量结果 */
  sample: MeasuredLayoutChild;
  /** 可选说明标签的最小与自然尺寸测量结果 */
  label?: MeasuredLayoutChild;
}>;

/** 提取图例子元素在最小与自然尺寸下的槽位大小，供成对流式布局使用 */
const pairedFlowChildOf = (child: MeasuredLayoutChild): PairedFlowItem['primary'] => ({
  minimum: child.minimum.slotSize,
  natural: child.natural.slotSize,
});

/**
 * 将已测量的离散图例项转换为成对流式布局所需的条目描述列表
 * @description 每个图例项的样本映射为主元素（`primary`），若存在说明标签则映射为辅元素（`secondary`）
 * @param items 已完成尺寸测量的离散图例项列表
 * @returns 与输入顺序一致的成对流式布局条目列表
 */
export const pairedFlowItemsOf = (items: ReadonlyArray<MeasuredLegendItem>): ReadonlyArray<PairedFlowItem> =>
  items.map(item => ({
    key: item.authored.key,
    sourceIndex: item.sourceIndex,
    primary: pairedFlowChildOf(item.sample),
    ...(item.label === undefined ? {} : { secondary: pairedFlowChildOf(item.label) }),
  }));
