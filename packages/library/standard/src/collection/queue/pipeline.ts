import type { CompositeContext, IRPath } from '@retikz/core';
import type { Position } from '@retikz/math';

import { LINEAR_DIRECTION_VECTOR, layoutCells, createOperationArrow, layoutLinearCells } from '../_cell';
import type { CellExtra, CellLayout, CellLayoutState } from '../_cell';
import type { CanonicalQueue } from './resolve';
import { resolveQueue } from './resolve';
import type { IRQueue } from './schema';

/** 规范化队列集合配置并生成稳定的布局结构输入 */
export const prepareQueue = (source: IRQueue, context?: CompositeContext): CanonicalQueue =>
  resolveQueue(source, context?.theme.tokens.spacing);

/** 计算队列集合的尺寸贡献或单元格、双边开口边框与出入队箭头布局 */
export const layoutQueue: CellLayout<CanonicalQueue> = (structure, request, base) => {
  const state: CellLayoutState = { context: base, request, ordinal: 0 };

  const { namespace, type, items, layout, defaultCell, label, arrow, border, padding, ...scope } = structure;
  const { input, output } = arrow;
  void namespace;
  void type;
  const { cells, width, height } = layoutLinearCells(items, { ...layout, padding, role: 'queue-cell' }, scope, state);
  if (state.request.kind === 'contribution') return layoutCells([], { width, height, scope }, request);
  const extra: Array<CellExtra> = [];
  if (border !== undefined) {
    const horizontal = layout.direction === 'left' || layout.direction === 'right';
    const path: IRPath = {
      ...border,
      type: 'path',
      children: horizontal
        ? [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [width, 0] },
            { type: 'step', kind: 'move', to: [0, height] },
            { type: 'step', kind: 'line', to: [width, height] },
          ]
        : [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [0, height] },
            { type: 'step', kind: 'move', to: [width, 0] },
            { type: 'step', kind: 'line', to: [width, height] },
          ],
    };
    extra.push({ type: 'scope', children: [path] });
  }
  if (cells.length > 0) {
    const [dx, dy] = LINEAR_DIRECTION_VECTOR[layout.direction];
    const half = dx === 0 ? height / 2 : width / 2;
    const point = (distance: number): Position => [width / 2 + dx * distance, height / 2 + dy * distance];
    if (input)
      extra.push({ type: 'scope', children: [createOperationArrow(input, [point(half + 32), point(half + 8)])] });
    if (output)
      extra.push({ type: 'scope', children: [createOperationArrow(output, [point(-half - 8), point(-half - 32)])] });
  }
  return layoutCells(cells, { width, height, scope, extra, decoration: { label, style: defaultCell?.style } }, request);
};
