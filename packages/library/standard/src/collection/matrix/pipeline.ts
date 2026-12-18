import type { CompositeLayoutContext, CompositeLayoutRequest } from '@retikz/core';

import { layoutCells, measureCell } from '../_cell';
import type { CellAnswer, CellExtra, CellPlacement, CellRun, MeasuredCell, SelectedCellContent } from '../_cell';
import { measureCollectionIndex, measureCollectionIndexSize } from '../_index';
import type { CanonicalMatrix } from './resolve';
import { resolveMatrix } from './resolve';
import type { IRMatrix } from './schema';

/** 规范化矩阵集合配置并生成稳定的布局结构输入 */
export const prepareMatrix = (source: IRMatrix): CanonicalMatrix => resolveMatrix(source);

/** 计算矩阵集合的尺寸贡献或二维网格单元格与行列索引布局 */
export const layoutMatrix = (
  structure: CanonicalMatrix,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CellAnswer => {
  const context: CellRun = { context: base, request, ordinal: 0 };

  const { namespace: _namespace, type: _type, items, layout, index, defaultCell, label, ...scope } = structure;
  void _namespace;
  void _type;
  const rows = items.length,
    columns = items[0]?.length ?? 0;
  if (rows === 0 || columns === 0)
    return layoutCells([], { width: 0, height: 0, scope, decoration: { label, style: defaultCell?.style } }, context);

  // 每个单元格只测量一次，取各列最大宽度与各行最大高度作为共享轨道尺寸，并复用测量结果
  const widths = Array<number>(columns).fill(0),
    heights = Array<number>(rows).fill(0);
  const measured: Array<Array<MeasuredCell>> = [];

  for (let r = 0; r < rows; r++) {
    const row: Array<MeasuredCell> = [];

    for (let c = 0; c < columns; c++) {
      const cell = measureCell(items[r][c], context, scope);
      row.push(cell);
      widths[c] = Math.max(widths[c], cell.width);
      heights[r] = Math.max(heights[r], cell.height);
    }

    measured.push(row);
  }

  if (context.request.kind === 'contribution') {
    const contributionStrips = { row: 0, column: 0 };
    for (const axis of ['row', 'column'] as const) {
      const options = index[axis];
      if (!options) continue;
      let visible = false;
      const count = axis === 'row' ? rows : columns;
      const measureAxis = axis === 'row' ? 'x' : 'y';
      for (let i = 0; i < count; i++) {
        const size = measureCollectionIndexSize(options, i, measureAxis, scope, context, axis);
        if (size === undefined) continue;
        visible = true;
        contributionStrips[axis] = Math.max(contributionStrips[axis], size);
      }
      if (visible) contributionStrips[axis] += axis === 'row' ? layout.gap.column : layout.gap.row;
    }
    const gridWidth = widths.reduce((sum, value) => sum + value, 0) + (columns - 1) * layout.gap.column;
    const gridHeight = heights.reduce((sum, value) => sum + value, 0) + (rows - 1) * layout.gap.row;
    return layoutCells(
      [],
      { width: gridWidth + contributionStrips.row, height: gridHeight + contributionStrips.column, scope },
      context,
    );
  }

  // 测量行列索引并计算侧边预留宽度或高度；空标签保留占位，仅存在可见标签时追加索引与网格的间距
  const axisResults: { row: Array<SelectedCellContent | undefined>; column: Array<SelectedCellContent | undefined> } = {
    row: [],
    column: [],
  };
  const strips = { row: 0, column: 0 };

  for (const axis of ['row', 'column'] as const) {
    const options = index[axis];
    if (!options) continue;

    let visible = false;

    for (let i = 0; i < (axis === 'row' ? rows : columns); i++) {
      const result = measureCollectionIndex(options, i, scope, context, axis);
      if (result === undefined) {
        axisResults[axis].push(undefined);
        continue;
      }

      axisResults[axis].push(result);
      visible = true;
      strips[axis] = Math.max(strips[axis], axis === 'row' ? result.slotSize.width : result.slotSize.height);
    }

    if (visible) strips[axis] += axis === 'row' ? layout.gap.column : layout.gap.row;
  }

  // 汇总轨道与间距得到网格本体尺寸；前置索引预留空间转为网格起始偏移
  const gridWidth = widths.reduce((sum, value) => sum + value, 0) + (columns - 1) * layout.gap.column;
  const gridHeight = heights.reduce((sum, value) => sum + value, 0) + (rows - 1) * layout.gap.row;
  const xOffset = index.row && index.row.position === 'before' ? strips.row : 0;
  const yOffset = index.column && index.column.position === 'before' ? strips.column : 0;
  const cells: Array<CellPlacement> = [],
    extra: Array<CellExtra> = [];
  let y = yOffset;

  // 按共享轨道排布单元格；显式指定宽高的单元格保留自身测量尺寸，其余单元格铺满所在轨道
  for (let r = 0; r < rows; r++) {
    let x = xOffset;

    for (let c = 0; c < columns; c++) {
      const cell = measured[r][c];
      cells.push({
        measured: cell,
        x,
        y,
        width: typeof cell.cell.layout.width === 'number' ? cell.width : widths[c],
        height: typeof cell.cell.layout.height === 'number' ? cell.height : heights[r],
        role: 'matrix-cell',
      });
      x += widths[c] + layout.gap.column;
    }

    y += heights[r] + layout.gap.row;
  }

  // 将行列索引居中对齐到对应轨道的侧边区域，扣除测量边界偏移后直接回放结果
  for (const axis of ['row', 'column'] as const) {
    const options = index[axis];
    if (!options) continue;

    const rowAxis = axis === 'row';
    const tracks = rowAxis ? heights : widths;
    const stripSize = strips[axis] - (rowAxis ? layout.gap.column : layout.gap.row);
    const stripPosition =
      options.position === 'before' ? 0 : rowAxis ? gridWidth + layout.gap.column : gridHeight + layout.gap.row;
    let cursor = rowAxis ? yOffset : xOffset;

    for (let i = 0; i < tracks.length; i++) {
      const result = axisResults[axis][i];
      if (result)
        extra.push({
          layout: result.selected,
          environment: {
            transforms: [
              {
                kind: 'translate',
                x:
                  (rowAxis ? stripPosition + stripSize / 2 : cursor + tracks[i] / 2) -
                  result.slotSize.width / 2 -
                  result.allocationBounds.x,
                y:
                  (rowAxis ? cursor + tracks[i] / 2 : stripPosition + stripSize / 2) -
                  result.slotSize.height / 2 -
                  result.allocationBounds.y,
              },
            ],
          },
        });

      cursor += tracks[i] + (rowAxis ? layout.gap.row : layout.gap.column);
    }
  }

  // 汇总单元格、索引与整体标签装饰，矩阵总尺寸包含两轴索引预留区域
  return layoutCells(
    cells,
    {
      width: gridWidth + strips.row,
      height: gridHeight + strips.column,
      scope,
      extra,
      decoration: { label, style: defaultCell?.style },
    },
    context,
  );
};
