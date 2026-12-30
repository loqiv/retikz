import type { CompositeCompileScopeProperties, resolveBoxSpacing } from '@retikz/core';

import { measureCell } from './pipeline';
import type { CellPlacement, CellLayoutState } from './pipeline';
import type { CanonicalCell } from './resolve';

/** 线性排列一组单元格所需的物理布局参数 */
type LinearCellLayoutOptions = {
  /** 单元格按输入顺序递增的主轴排列方向 */
  direction: 'up' | 'down' | 'left' | 'right';
  /** 相邻单元格之间的间距 */
  gap: number;
  /** 单元格整体包围盒四周的外侧留白 */
  padding: ReturnType<typeof resolveBoxSpacing>;
  /** 写入每个单元格放置结果的角色类别 */
  role: CellPlacement['role'];
};

/** 测量规范化单元格并沿主轴线性排列（`'up'`/`'left'` 反向）；交叉轴未设固定尺寸的单元格拉伸对齐最大尺寸，设固定尺寸的居中放置 */
export const layoutLinearCells = (
  items: Array<CanonicalCell>,
  options: LinearCellLayoutOptions,
  scope: CompositeCompileScopeProperties,
  state: CellLayoutState,
) => {
  const { direction, gap, padding, role } = options;
  const horizontal = direction === 'left' || direction === 'right';
  const reverse = direction === 'up' || direction === 'left';
  let mainSize = 0;
  let crossSize = 0;
  const measured = items.map(cell => {
    const result = measureCell(cell, state, scope);
    mainSize += horizontal ? result.width : result.height;
    crossSize = Math.max(crossSize, horizontal ? result.height : result.width);
    return result;
  });
  mainSize += Math.max(0, items.length - 1) * gap;
  const width = (horizontal ? mainSize : crossSize) + padding.left + padding.right;
  const height = (horizontal ? crossSize : mainSize) + padding.top + padding.bottom;
  if (state.request.kind === 'contribution') return { cells: [], width, height };
  let cursor = 0;
  const cells: Array<CellPlacement> = measured.map(value => {
    const cellWidth = horizontal || typeof value.cell.layout.width === 'number' ? value.width : crossSize;
    const cellHeight = !horizontal || typeof value.cell.layout.height === 'number' ? value.height : crossSize;
    const size = horizontal ? cellWidth : cellHeight;
    const main = reverse ? mainSize - cursor - size : cursor;
    cursor += size + gap;
    return {
      measured: value,
      x: padding.left + (horizontal ? main : (crossSize - cellWidth) / 2),
      y: padding.top + (horizontal ? (crossSize - cellHeight) / 2 : main),
      width: cellWidth,
      height: cellHeight,
      role,
    };
  });
  return { cells, width, height };
};
