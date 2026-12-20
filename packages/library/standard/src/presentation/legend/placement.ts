import type { CompositeCompileScopeProperties, LayoutProposal } from '@retikz/core';
import { LayoutAlignment, calculateLayoutAxisSize, compensatedLayoutSum } from '@retikz/layout';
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

/** 使用误差补偿求和计算容器内边距在指定物理轴上的两侧总和 */
export const paddingAxisSize = (
  padding: Readonly<{ top: number; right: number; bottom: number; left: number }>,
  axis: 'x' | 'y',
): number =>
  axis === 'x'
    ? compensatedLayoutSum([padding.left, padding.right])
    : compensatedLayoutSum([padding.top, padding.bottom]);

/** 合并标题、正文、标题间距与容器内边距得到图例根容器单轴最小与自然尺寸；`stackTitle` 为 `true` 时纵向累加，否则取两者较大值 */
export const rootProfile = (
  title: Readonly<{ minimum: number; natural: number }>,
  body: Readonly<{ minimum: number; natural: number }>,
  paddingSize: number,
  titleGap: number,
  stackTitle: boolean,
): Readonly<{ minimum: number; natural: number }> => ({
  minimum: stackTitle
    ? compensatedLayoutSum([paddingSize, title.minimum, body.minimum, titleGap])
    : compensatedLayoutSum([paddingSize, Math.max(title.minimum, body.minimum)]),
  natural: stackTitle
    ? compensatedLayoutSum([paddingSize, title.natural, body.natural, titleGap])
    : compensatedLayoutSum([paddingSize, Math.max(title.natural, body.natural)]),
});

/** 按容器尺寸策略与父级布局提案解析图例在指定物理轴上的最终分配尺寸 */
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
