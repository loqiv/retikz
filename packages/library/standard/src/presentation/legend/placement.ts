import type { CompositeCompileScopeProperties, LayoutProposal } from '@retikz/core';
import {
  LayoutAlignment,
  compensatedLayoutSum,
  calculateFlexLineCrossMetrics,
  calculateFlexLineMainProfile,
  calculateLayoutAxisSize,
} from '@retikz/layout';
import type { BoundsRect } from '@retikz/math';

import type { CanonicalLegend } from './resolve';

/** 从规范化图例配置中剥离图例专属布局字段，保留透传给根作用域的通用属性 */
export const authoredScopePropsOf = (node: CanonicalLegend): CompositeCompileScopeProperties => {
  const {
    namespace: _namespace,
    type: _type,
    title,
    titleGap,
    contentAlign,
    size,
    padding,
    overflow,
    content,
    ...scopeProps
  } = node;
  void _namespace;
  void _type;
  void title;
  void titleGap;
  void contentAlign;
  void size;
  void padding;
  void overflow;
  void content;

  return scopeProps;
};

/**
 * 计算容器内边距在指定物理坐标轴上的两侧总和
 * @param padding 展开后的四边内边距数值
 * @param axis 目标坐标轴，`'x'` 汇总左右内边距，`'y'` 汇总上下内边距
 * @returns 经误差补偿求和后的轴向总内边距
 */
export const paddingAxisSize = (
  padding: Readonly<{ top: number; right: number; bottom: number; left: number }>,
  axis: 'x' | 'y',
): number =>
  axis === 'x'
    ? compensatedLayoutSum([padding.left, padding.right])
    : compensatedLayoutSum([padding.top, padding.bottom]);

/** 将标题或正文的最小与自然尺寸封装为零边距、不伸缩的弹性布局项描述 */
const profileFlexItemOf = (
  key: string,
  sourceIndex: number,
  profile: Readonly<{ minimum: number; natural: number }>,
): Readonly<{
  key: string;
  sourceIndex: number;
  flexBaseSlot: number;
  min: number;
  grow: number;
  shrink: number;
  marginStart: number;
  marginEnd: number;
}> => ({
  key,
  sourceIndex,
  flexBaseSlot: profile.natural,
  min: profile.minimum,
  grow: 0,
  shrink: 0,
  marginStart: 0,
  marginEnd: 0,
});

/** 合并标题与正文两个结构块在交叉轴上的尺寸，分别取两者最小尺寸与自然尺寸的较大值 */
const flexCrossProfileOf = (
  first: Readonly<{ minimum: number; natural: number }>,
  second: Readonly<{ minimum: number; natural: number }>,
): Readonly<{ minimum: number; natural: number }> => ({
  minimum: calculateFlexLineCrossMetrics([
    { slotSize: first.minimum, marginStart: 0, marginEnd: 0, alignment: LayoutAlignment.Start },
    { slotSize: second.minimum, marginStart: 0, marginEnd: 0, alignment: LayoutAlignment.Start },
  ]).size,
  natural: calculateFlexLineCrossMetrics([
    { slotSize: first.natural, marginStart: 0, marginEnd: 0, alignment: LayoutAlignment.Start },
    { slotSize: second.natural, marginStart: 0, marginEnd: 0, alignment: LayoutAlignment.Start },
  ]).size,
});

/**
 * 合并标题、正文、标题间距与容器内边距，得到图例根容器在单轴上的最小与自然尺寸
 * @param title 标题在该轴上的最小与自然尺寸
 * @param body 正文在该轴上的最小与自然尺寸
 * @param paddingSize 该轴两侧内边距之和
 * @param titleGap 标题与正文之间的间距，仅在堆叠方向生效
 * @param stackTitle 为 `true` 时沿当前轴纵向累加标题、间距与正文；为 `false` 时取标题与正文两者的较大值
 * @returns 图例根容器在该轴上的最小与自然尺寸
 */
export const rootProfile = (
  title: Readonly<{ minimum: number; natural: number }>,
  body: Readonly<{ minimum: number; natural: number }>,
  paddingSize: number,
  titleGap: number,
  stackTitle: boolean,
): Readonly<{ minimum: number; natural: number }> => {
  const profileItems = [profileFlexItemOf('title', 0, title), profileFlexItemOf('body', 1, body)];
  const profile = stackTitle
    ? calculateFlexLineMainProfile(profileItems, [0, 1], titleGap)
    : flexCrossProfileOf(title, body);

  return {
    minimum: compensatedLayoutSum([paddingSize, profile.minimum]),
    natural: compensatedLayoutSum([paddingSize, profile.natural]),
  };
};

/**
 * 按容器尺寸策略与父级布局提案解析图例在指定物理轴上的最终分配尺寸
 * @param node 规范化后的图例配置
 * @param context 复合节点编译上下文
 * @param axis 目标坐标轴
 * @param profile 图例根容器在该轴上的最小与自然尺寸
 * @returns 解析得到的该轴最终分配尺寸
 */
export const calculateLegendAxisSize = (
  node: CanonicalLegend,
  context: { proposal: LayoutProposal },
  axis: 'x' | 'y',
  profile: Readonly<{ minimum: number; natural: number }>,
): number =>
  calculateLayoutAxisSize({
    axis,
    policy: node.size[axis],
    proposal: context.proposal[axis],
    minimumContribution: profile.minimum,
    naturalContribution: profile.natural,
  }).allocationSize;

/** 按内容对齐方式计算图例结构块在内容区域内的水平起始坐标 */
export const alignedContentX = (
  contentBounds: BoundsRect,
  structuralWidth: number,
  alignment: CanonicalLegend['contentAlign'],
): number => {
  switch (alignment) {
    case LayoutAlignment.End:
      return contentBounds.x + contentBounds.width - structuralWidth;
    case LayoutAlignment.Center:
      return contentBounds.x + (contentBounds.width - structuralWidth) / 2;
    default:
      return contentBounds.x;
  }
};
