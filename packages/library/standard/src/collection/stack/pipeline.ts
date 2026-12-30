import type { CompositeContext, IRPath } from '@retikz/core';
import type { Position } from '@retikz/math';

import { LINEAR_DIRECTION_VECTOR, layoutCells, createOperationArrow, layoutLinearCells } from '../_cell';
import type { CellExtra, CellLayout, CellLayoutState } from '../_cell';
import type { CanonicalStack } from './resolve';
import { resolveStack } from './resolve';
import type { IRStack } from './schema';

/** 规范化栈集合配置并生成稳定的布局结构输入 */
export const prepareStack = (source: IRStack, context?: CompositeContext): CanonicalStack =>
  resolveStack(source, context?.theme.tokens.spacing);

/** 计算栈集合的尺寸贡献或单元格、三边开口边框与出入栈箭头布局 */
export const layoutStack: CellLayout<CanonicalStack> = (structure, request, base) => {
  const state: CellLayoutState = { context: base, request, ordinal: 0 };

  const { namespace, type, items, layout, defaultCell, label, arrow, border, padding, ...scope } = structure;
  const { input, output } = arrow;
  void namespace;
  void type;
  const { direction, reverseArrows } = layout;
  const { cells, width, height } = layoutLinearCells(items, { ...layout, padding, role: 'stack-cell' }, scope, state);
  if (state.request.kind === 'contribution') return layoutCells([], { width, height, scope }, request);
  const extra: Array<CellExtra> = [];
  if (border !== undefined) {
    // 从开放端一侧开始，连续经过封闭端两角，再到另一侧
    const corners: Record<typeof direction, Array<Position>> = {
      up: [
        [0, 0],
        [0, height],
        [width, height],
        [width, 0],
      ],
      down: [
        [width, height],
        [width, 0],
        [0, 0],
        [0, height],
      ],
      left: [
        [0, height],
        [width, height],
        [width, 0],
        [0, 0],
      ],
      right: [
        [width, 0],
        [0, 0],
        [0, height],
        [width, height],
      ],
    };
    const points = corners[direction];
    const path: IRPath = {
      ...border,
      type: 'path',
      children: points.map((point, index) =>
        index === 0 ? { type: 'step', kind: 'move', to: point } : { type: 'step', kind: 'line', to: point },
      ),
    };
    extra.push({ type: 'scope', children: [path] });
  }
  if (cells.length > 0) {
    const [dx, dy] = LINEAR_DIRECTION_VECTOR[direction];
    const half = dx === 0 ? height / 2 : width / 2;
    const separation = (dx === 0 ? width : height) / 4;
    const sideSign = reverseArrows ? -1 : 1;
    const point = (side: number, outward: number): Position => [
      width / 2 + dx * (half + outward) - dy * side * sideSign,
      height / 2 + dy * (half + outward) + dx * side * sideSign,
    ];
    if (input)
      extra.push({
        type: 'scope',
        children: [
          createOperationArrow(input, [point(-separation - 24, 32), point(-separation, 32), point(-separation, 8)]),
        ],
      });
    if (output)
      extra.push({
        type: 'scope',
        children: [
          createOperationArrow(output, [point(separation, 8), point(separation, 32), point(separation + 24, 32)]),
        ],
      });
  }
  return layoutCells(cells, { width, height, scope, extra, decoration: { label, style: defaultCell?.style } }, request);
};
