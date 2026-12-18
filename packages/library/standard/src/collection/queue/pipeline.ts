import type { CompositeLayoutContext, CompositeLayoutRequest, IRPath } from '@retikz/core';

import { layoutCells, createOperationArrow, layoutLinearCells, linearDirectionVector } from '../_cell';
import type { CellAnswer, CellExtra, CellRun } from '../_cell';
import type { CanonicalQueue } from './resolve';
import { resolveQueue } from './resolve';
import type { IRQueue } from './schema';

/** 规范化队列集合配置并生成稳定的布局结构输入 */
export const prepareQueue = (source: IRQueue): CanonicalQueue => resolveQueue(source);

/** 计算队列集合的尺寸贡献或单元格、双边开口边框与出入队箭头布局 */
export const layoutQueue = (
  structure: CanonicalQueue,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CellAnswer => {
  const context: CellRun = { context: base, request, ordinal: 0 };

  const { namespace, type, items, layout, defaultCell, label, arrow, border, padding, ...scope } = structure;
  const { input, output } = arrow;
  void namespace;
  void type;
  const { cells, width, height } = layoutLinearCells(items, { ...layout, padding, role: 'queue-cell' }, scope, context);
  if (context.request.kind === 'contribution') return layoutCells([], { width, height, scope }, context);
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
    const [dx, dy] = linearDirectionVector(layout.direction);
    const half = dx === 0 ? height / 2 : width / 2;
    const point = (distance: number): [number, number] => [width / 2 + dx * distance, height / 2 + dy * distance];
    if (input)
      extra.push({ type: 'scope', children: [createOperationArrow(input, [point(half + 32), point(half + 8)])] });
    if (output)
      extra.push({ type: 'scope', children: [createOperationArrow(output, [point(-half - 8), point(-half - 32)])] });
  }
  return layoutCells(cells, { width, height, scope, extra, decoration: { label, style: defaultCell?.style } }, context);
};
