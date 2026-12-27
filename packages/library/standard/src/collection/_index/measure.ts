import type { CompositeLayoutContext, IRScopeProperties } from '@retikz/core';
import { intrinsicLayoutProposal } from '@retikz/layout';

import { selectContent } from '../_cell';
import type { CanonicalCollectionIndex } from './resolve';

const declare = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  scope: IRScopeProperties,
  context: Pick<CompositeLayoutContext, 'withScope'>,
  role: string,
) => {
  const text = options.labels === undefined ? String(options.start + index) : options.labels[index];
  if (text === '') return undefined;
  return context.withScope(scope).getOrCreateChild(role + ':' + index, () => ({
    type: 'node',
    position: [0, 0],
    text,
    style: { fill: 'none', stroke: 'none', ...options.style },
    layout: { padding: 0, margin: 0 },
  }));
};

/** 按自然尺寸提案选定集合索引标签的布局结果；标签为空字符串时返回 `undefined` */
export const measureCollectionIndex = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  scope: IRScopeProperties,
  context: CompositeLayoutContext,
  role = 'index',
) => {
  const child = declare(options, index, scope, context, role);
  return child && selectContent(context, child);
};

/** 在 contribution 阶段测量集合索引标签沿指定物理轴的自然尺寸 */
export const measureCollectionIndexSize = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  axis: 'x' | 'y',
  scope: IRScopeProperties,
  context: Pick<CompositeLayoutContext, 'withScope' | 'tryMeasureChild' | 'raise'>,
  role = 'index',
) => {
  const child = declare(options, index, scope, context, role);
  if (!child) return undefined;
  const probe = context.tryMeasureChild(child, intrinsicLayoutProposal('natural'), axis);
  if (probe.kind === 'failed') return context.raise(probe.failure);
  return probe.result.axis === 'x' ? probe.result.width : probe.result.height;
};
