import type { IRScopeProperties, CompositeCompileContext } from '@retikz/core';
import { intrinsicLayoutProposal, requireLayoutProbe } from '@retikz/layout';

import type { CanonicalCollectionIndex } from './resolve';

/**
 * 测量指定序号位置的集合索引标签自然尺寸
 * @description 当该位置对应的标签文本为空字符串时返回 `undefined`，保留槽位但不渲染文本节点
 * @param options 已启用并规范化的集合索引配置
 * @param index 从 `0` 开始的单元格序号
 * @param scope 供索引文本测量继承的父级作用域配置
 * @param context 复合组件编译上下文
 * @returns 索引文本的自然布局探测结果；文本为空字符串时返回 `undefined`
 */
export const measureCollectionIndex = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  scope: IRScopeProperties,
  context: CompositeCompileContext,
) => {
  const text = options.labels === undefined ? String(options.start + index) : options.labels[index];
  if (text === '') return undefined;

  return requireLayoutProbe(
    context.withScope(scope),
    {
      type: 'node',
      position: [0, 0],
      text,
      style: { fill: 'none', stroke: 'none', ...options.style },
      layout: { padding: 0, margin: 0 },
    },
    intrinsicLayoutProposal('natural'),
  );
};

/**
 * 仅在 contribution 测量阶段获取指定序号集合索引标签在目标轴上的自然尺寸，避免完整子图编译与回放状态构造
 * @param options 已启用并规范化的集合索引配置
 * @param index 从 `0` 开始的单元格序号
 * @param axis 待测量的轴向（`'x'` 返回宽度，`'y'` 返回高度）
 * @param scope 供索引文本测量继承的父级作用域配置
 * @param context 复合组件编译上下文
 * @returns 索引文本在目标轴上的自然尺寸；文本为空字符串时返回 `undefined`
 */
export const measureCollectionIndexSize = (
  options: Exclude<CanonicalCollectionIndex, false>,
  index: number,
  axis: 'x' | 'y',
  scope: IRScopeProperties,
  context: CompositeCompileContext,
): number | undefined => {
  const text = options.labels === undefined ? String(options.start + index) : options.labels[index];
  if (text === '') return undefined;

  const probe = context.withScope(scope).measureChild(
    {
      type: 'node',
      position: [0, 0],
      text,
      style: { fill: 'none', stroke: 'none', ...options.style },
      layout: { padding: 0, margin: 0 },
    },
    intrinsicLayoutProposal('natural'),
    axis,
  );
  if (probe.kind === 'failed') return context.raise(probe.failure);
  return probe.result.axis === 'x' ? probe.result.width : probe.result.height;
};
