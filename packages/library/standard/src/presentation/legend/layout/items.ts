import type { MeasuredLayoutChild, TrackFlowItem, TrackFlowMeasuredSlot } from '@retikz/layout';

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

/** 提取图例子元素在最小与自然尺寸下的槽位大小，供多槽轨道流使用 */
const trackFlowSlotOf = (child: MeasuredLayoutChild): TrackFlowMeasuredSlot => ({
  minimum: child.minimum.slotSize,
  natural: child.natural.slotSize,
});

/**
 * 将已测量的离散图例项转换为轨道流布局所需的条目描述列表
 * @description 每个图例项的样本映射为槽 0，若存在说明标签则映射为槽 1
 * @param items 已完成尺寸测量的离散图例项列表
 * @returns 与输入顺序一致的轨道流条目列表
 */
export const trackFlowItemsOf = (items: ReadonlyArray<MeasuredLegendItem>): ReadonlyArray<TrackFlowItem> =>
  items.map(item => ({
    key: item.authored.key,
    sourceIndex: item.sourceIndex,
    slots:
      item.label === undefined
        ? [trackFlowSlotOf(item.sample)]
        : [trackFlowSlotOf(item.sample), trackFlowSlotOf(item.label)],
  }));
