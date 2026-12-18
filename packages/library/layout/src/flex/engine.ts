import type { LayoutAxisSpan } from '../_layout';
import {
  LayoutAlignment,
  LayoutAlignmentWithBaseline,
  LayoutDistribution,
  compensatedLayoutSum,
  distributeWeightedLayoutSizes,
  layoutEpsilon,
  calculateSpaceDistribution,
} from '../_layout';
import { FlexLayoutWrap } from './schema';

/** 参与 Flex 主轴尺寸计算的子项输入参数 */
export type FlexMainItem = Readonly<{
  /** 子项的稳定唯一标识 */
  key: string;
  /** 子项在原始输入列表中的零基索引 */
  sourceIndex: number;
  /** 弹性伸缩前的主轴基准槽位尺寸 */
  flexBaseSlot: number;
  /** 主轴槽位允许的最小尺寸 */
  min: number;
  /** 主轴槽位允许的最大尺寸，省略时不设上限 */
  max?: number;
  /** 主轴存在剩余空间时的放大权重 */
  grow: number;
  /** 主轴空间不足时的收缩权重 */
  shrink: number;
  /** 主轴起始方向的外边距 */
  marginStart: number;
  /** 主轴结束方向的外边距 */
  marginEnd: number;
}>;

/** Flex 换行分行计算的配置选项 */
type FlexLineFormationOptions = {
  /** 换行策略与交叉轴行排列方向 */
  wrap: FlexLayoutWrap;
  /** 主轴可用空间上限，省略时不按主轴长度触发换行 */
  availableMainSize?: number;
  /** 同一行相邻子项之间的固定间距 */
  gap: number;
};

/** Flex 单行或整组行在主轴上的最小尺寸与自然尺寸汇总 */
export type FlexLineMainProfile = Readonly<{
  /** 包含子项外边距与项间距的最小主轴尺寸 */
  minimum: number;
  /** 包含子项外边距与项间距的自然主轴尺寸 */
  natural: number;
}>;

/** 参与单行交叉轴尺寸与基线计算的子项输入参数 */
export type FlexCrossItem = Readonly<{
  /** 子项在交叉轴上的槽位尺寸 */
  slotSize: number;
  /** 交叉轴起始侧的外边距 */
  marginStart: number;
  /** 交叉轴结束侧的外边距 */
  marginEnd: number;
  /** 子项在当前行内的交叉轴对齐方式 */
  alignment: LayoutAlignmentWithBaseline;
  /** 首基线相对于槽位起始边的偏移量 */
  firstBaselineOffset?: number;
  /** 末基线相对于槽位起始边的偏移量 */
  lastBaselineOffset?: number;
}>;

/** 单行在交叉轴上的最终需求尺寸与基线对齐位置 */
export type FlexLineCrossMetrics = Readonly<{
  /** 同时满足所有子项外框尺寸与基线对齐所需的行交叉轴尺寸 */
  size: number;
  /** 首基线对齐目标线相对于行起始边的偏移量，仅行内存在首基线对齐子项时提供 */
  firstTarget?: number;
  /** 末基线对齐目标线相对于行起始边的偏移量，仅行内存在末基线对齐子项时提供 */
  lastTarget?: number;
}>;

/** 已确定交叉轴起始位置与最终尺寸的行槽位信息 */
type FlexCrossLine = Omit<FlexLineCrossMetrics, 'size'> & {
  /** 行槽位在交叉轴上的起始坐标 */
  crossStart: number;
  /** 行槽位最终分配到的交叉轴尺寸 */
  finalCrossSize: number;
};

/** 参与交叉轴行排布的可变行状态子集 */
type PositionableFlexLine = {
  /** 按行内子项与基线求得的初始交叉轴尺寸 */
  initialCrossSize: number;
  /** 行槽位最终分配到的交叉轴尺寸 */
  finalCrossSize: number;
  /** 行槽位在交叉轴上的起始坐标 */
  crossStart: number;
  /** 末基线对齐目标线相对于行起始边的偏移量 */
  lastTarget?: number;
};

/** 交叉轴多行排布的配置选项 */
type FlexLinePositionOptions = Readonly<{
  /** 多行在交叉轴上的空间分布方式 */
  alignContent: LayoutDistribution;
  /** 换行策略与交叉轴行排列方向 */
  wrap: FlexLayoutWrap;
  /** 容器内容区在交叉轴上的起始位置与可用长度 */
  crossContent: LayoutAxisSpan;
  /** 相邻行之间的固定交叉轴间距 */
  crossGap: number;
  /** 所有行初始交叉轴尺寸与行间距之和 */
  initialLineCrossTotal: number;
}>;

/** 计算子项 `flexBaseSlot` 受 `min`/`max` 约束后的初始主轴槽位尺寸 */
const hypotheticalMainSlotOf = (item: FlexMainItem): number =>
  item.max === undefined
    ? Math.max(item.flexBaseSlot, item.min)
    : Math.min(Math.max(item.flexBaseSlot, item.min), item.max);

/** 计算子项参与换行判断时的外部主轴尺寸（初始槽位尺寸与起止外边距之和） */
const hypotheticalOuterMainSizeOf = (item: FlexMainItem): number =>
  compensatedLayoutSum([item.marginStart, hypotheticalMainSlotOf(item), item.marginEnd]);

/**
 * 计算单条 Flex 行在主轴上的最小尺寸与自然尺寸
 * @param items 容器内所有 Flex 子项的主轴参数列表
 * @param itemIndexes 当前行包含的子项索引列表
 * @param gap 同一行相邻子项之间的固定间距
 * @returns 包含子项外边距与行内间距的最小及自然主轴尺寸
 */
export const calculateFlexLineMainProfile = (
  items: ReadonlyArray<FlexMainItem>,
  itemIndexes: ReadonlyArray<number>,
  gap: number,
): FlexLineMainProfile => {
  const gapTotal = gap * Math.max(0, itemIndexes.length - 1);
  const minimum = compensatedLayoutSum([
    ...itemIndexes.map(index => {
      const item = items[index];
      return compensatedLayoutSum([item.marginStart, item.min, item.marginEnd]);
    }),
    gapTotal,
  ]);
  const natural = compensatedLayoutSum([
    ...itemIndexes.map(index => hypotheticalOuterMainSizeOf(items[index])),
    gapTotal,
  ]);

  return { minimum, natural };
};

/** 汇总多条 Flex 行的主轴尺寸，取各行最小尺寸与自然尺寸的最大值（空列表均为 `0`） */
export const calculateFlexLinesMainProfile = (lines: ReadonlyArray<FlexLineMainProfile>): FlexLineMainProfile => ({
  minimum: lines.length === 0 ? 0 : Math.max(...lines.map(line => line.minimum)),
  natural: lines.length === 0 ? 0 : Math.max(...lines.map(line => line.natural)),
});

/** 沿交叉轴累加多条 Flex 行的最小尺寸、自然尺寸及行间固定间距 */
export const calculateFlexLinesCrossProfile = (
  lines: ReadonlyArray<FlexLineMainProfile>,
  gap: number,
): FlexLineMainProfile => {
  const gapTotal = gap * Math.max(0, lines.length - 1);

  return {
    minimum: compensatedLayoutSum([...lines.map(line => line.minimum), gapTotal]),
    natural: compensatedLayoutSum([...lines.map(line => line.natural), gapTotal]),
  };
};

/** 按原始输入顺序将子项划分为 Flex 行（反向排列仅在定位阶段处理）。`nowrap` 或未提供有限主轴空间时归为单行，输入为空返回空数组 */
export const formFlexLines = (
  items: ReadonlyArray<FlexMainItem>,
  options: FlexLineFormationOptions,
): Array<Array<number>> => {
  const traversal = items.map((_, index) => index);
  if (traversal.length === 0) return [];
  if (options.wrap === 'nowrap' || options.availableMainSize === undefined) {
    return [traversal];
  }

  const lines: Array<Array<number>> = [];
  let current: Array<number> = [];
  let used = 0;

  for (const index of traversal) {
    const outerSize = hypotheticalOuterMainSizeOf(items[index]);
    const candidate = current.length === 0 ? outerSize : compensatedLayoutSum([used, options.gap, outerSize]);
    if (
      current.length > 0 &&
      candidate > options.availableMainSize + layoutEpsilon(candidate, options.availableMainSize)
    ) {
      lines.push(current);
      current = [index];
      used = outerSize;
    } else {
      current.push(index);
      used = candidate;
    }
  }

  lines.push(current);

  return lines;
};

/** 在单条 Flex 行内按 `grow` 或 `shrink * flexBaseSlot` 分配主轴槽位尺寸并返回剩余空间，触及上下限的子项冻结后继续重分配 */
export const calculateFlexLineMainSizes = (
  items: ReadonlyArray<FlexMainItem>,
  availableMainSize: number,
  gap: number,
): { values: Array<number>; remaining: number } => {
  const outerFixed = compensatedLayoutSum([
    ...items.flatMap(item => [item.marginStart, item.marginEnd]),
    gap * Math.max(0, items.length - 1),
  ]);

  const distributable = Math.max(0, availableMainSize - outerFixed);
  const hypothetical = items.map(hypotheticalMainSlotOf);
  const initialFree = distributable - compensatedLayoutSum(hypothetical);
  const growing = initialFree > layoutEpsilon(distributable, distributable - initialFree);
  const weighted = items.map((item, index) => ({
    base: hypothetical[index],
    min: item.min,
    ...(item.max === undefined ? {} : { max: item.max }),
    weight: growing ? item.grow : item.shrink * item.flexBaseSlot,
  }));
  const distributed = distributeWeightedLayoutSizes(weighted, distributable);

  return {
    values: distributed.values,
    remaining: availableMainSize - outerFixed - compensatedLayoutSum(distributed.values),
  };
};

/**
 * 计算单条 Flex 行的交叉轴需求尺寸与基线对齐位置
 * @description 综合所有子项的外框尺寸、首基线对齐组与末基线对齐组所需的上下延展量，取最大值作为行交叉轴尺寸
 * @param items 当前行内各子项的交叉轴尺寸、外边距与对齐参数列表
 * @returns 行交叉轴需求尺寸及按需计算的首、末基线对齐偏移
 */
export const calculateFlexLineCrossMetrics = (items: ReadonlyArray<FlexCrossItem>): FlexLineCrossMetrics => {
  let ordinary = 0;
  let firstAscent = 0;
  let firstDescent = 0;
  let lastAscent = 0;
  let lastDescent = 0;
  let hasFirst = false;
  let hasLast = false;

  for (const item of items) {
    const offset = item.firstBaselineOffset ?? 0;
    const lastOffset = item.lastBaselineOffset ?? item.slotSize;
    ordinary = Math.max(ordinary, compensatedLayoutSum([item.marginStart, item.slotSize, item.marginEnd]));
    if (item.alignment === LayoutAlignmentWithBaseline.FirstBaseline) {
      firstAscent = Math.max(firstAscent, item.marginStart + offset);
      firstDescent = Math.max(firstDescent, item.slotSize - offset + item.marginEnd);
      hasFirst = true;
    }

    if (item.alignment === LayoutAlignmentWithBaseline.LastBaseline) {
      lastAscent = Math.max(lastAscent, item.marginStart + lastOffset);
      lastDescent = Math.max(lastDescent, item.slotSize - lastOffset + item.marginEnd);
      hasLast = true;
    }
  }

  const size = Math.max(ordinary, firstAscent + firstDescent, lastAscent + lastDescent);

  return {
    size,
    ...(hasFirst ? { firstTarget: firstAscent } : {}),
    ...(hasLast ? { lastTarget: size - lastDescent } : {}),
  };
};

/** 将交叉轴剩余空间按 `alignContent` 拆解为起始偏移、行间附加间距与行拉伸量。仅 `stretch` 且有正剩余空间时均分拉伸量 */
export const calculateFlexLineDistribution = (
  distribution: LayoutDistribution,
  remaining: number,
  lineCount: number,
): { leading: number; between: number; stretch: number } => {
  if (distribution === LayoutDistribution.Stretch && remaining > 0 && lineCount > 0) {
    return { leading: 0, between: 0, stretch: remaining / lineCount };
  }

  const nonStretch = distribution === LayoutDistribution.Stretch ? LayoutDistribution.Start : distribution;

  return { ...calculateSpaceDistribution(nonStretch, remaining, lineCount), stretch: 0 };
};

/** 原地更新各 Flex 行的最终交叉轴尺寸、末基线偏移与正向/反向起始坐标（含单行填满与多行 `alignContent` 分布） */
export const positionFlexLines = (
  lines: ReadonlyArray<PositionableFlexLine>,
  options: FlexLinePositionOptions,
): void => {
  const { alignContent, wrap, crossContent, crossGap, initialLineCrossTotal } = options;
  if (lines.length === 1) {
    lines[0].finalCrossSize = crossContent.size;
  }

  const crossRemaining = crossContent.size - initialLineCrossTotal;
  const lineDistribution =
    lines.length > 1
      ? calculateFlexLineDistribution(alignContent, crossRemaining, lines.length)
      : { leading: 0, between: 0, stretch: 0 };
  if (lines.length > 1 && lineDistribution.stretch !== 0) {
    lines.forEach(line => (line.finalCrossSize += lineDistribution.stretch));
  }

  lines.forEach(line => {
    if (line.lastTarget !== undefined) {
      line.lastTarget += line.finalCrossSize - line.initialCrossSize;
    }
  });

  const crossReverse = wrap === FlexLayoutWrap.WrapReverse;
  let crossCursor = crossReverse
    ? crossContent.start + crossContent.size - lineDistribution.leading
    : crossContent.start + lineDistribution.leading;

  for (const line of lines) {
    if (crossReverse) {
      crossCursor -= line.finalCrossSize;
      line.crossStart = crossCursor;
      crossCursor -= crossGap + lineDistribution.between;
    } else {
      line.crossStart = crossCursor;
      crossCursor += line.finalCrossSize + crossGap + lineDistribution.between;
    }
  }
};

/** 根据交叉轴对齐方式与基线偏移计算单个子项槽位在所属行内的交叉轴起始坐标 */
export const calculateFlexItemCrossSlotStart = (
  line: FlexCrossLine,
  slotSize: number,
  margins: { start: number; end: number },
  alignment: LayoutAlignmentWithBaseline,
  guideOffset: number,
): number => {
  if (alignment === LayoutAlignment.End) return line.crossStart + line.finalCrossSize - margins.end - slotSize;
  if (alignment === LayoutAlignment.Center) {
    const available = Math.max(0, line.finalCrossSize - margins.start - margins.end);
    return line.crossStart + margins.start + (available - slotSize) / 2;
  }

  if (alignment === LayoutAlignmentWithBaseline.FirstBaseline && line.firstTarget !== undefined) {
    return line.crossStart + line.firstTarget - guideOffset;
  }

  if (alignment === LayoutAlignmentWithBaseline.LastBaseline && line.lastTarget !== undefined) {
    return line.crossStart + line.lastTarget - guideOffset;
  }

  return line.crossStart + margins.start;
};
