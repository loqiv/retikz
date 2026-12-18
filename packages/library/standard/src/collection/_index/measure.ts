import type { IRScopeProperties } from '@retikz/core';
import { intrinsicLayoutProposal } from '@retikz/layout';

import { selectContent } from '../_cell';
import type { CellRun } from '../_cell';
import type { CanonicalCollectionIndex } from './resolve';

const declare = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  scope: IRScopeProperties,
  run: CellRun,
  role: string,
) => {
  const text = options.labels === undefined ? String(options.start + index) : options.labels[index];
  if (text === '') return undefined;
  return run.context.withScope(scope).getOrCreateChild(role + ':' + index, () => ({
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
  run: CellRun,
  role = 'index',
) => {
  const child = declare(options, index, scope, run, role);
  return child && selectContent(run.context, child);
};

/** 在 contribution 阶段测量集合索引标签沿指定物理轴的自然尺寸 */
export const measureCollectionIndexSize = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  axis: 'x' | 'y',
  scope: IRScopeProperties,
  run: CellRun,
  role = 'index',
) => {
  const child = declare(options, index, scope, run, role);
  if (!child) return undefined;
  const probe = run.context.tryMeasureChild(child, intrinsicLayoutProposal('natural'), axis);
  if (probe.kind === 'failed') return run.context.raise(probe.failure);
  return probe.result.axis === 'x' ? probe.result.width : probe.result.height;
};
