import type { CompositeLayoutContext, CompositeLayoutRequest } from '@retikz/core';

import { layoutCells, measureCell } from '../_cell';
import type { CellAnswer, CellExtra, CellPlacement, CellRun, MeasuredCell, SelectedCellContent } from '../_cell';
import { measureCollectionIndex, measureCollectionIndexSize } from '../_index';
import type { CanonicalArray } from './resolve';
import { resolveArray } from './resolve';
import { ArrayDirection, ArrayIndexPosition } from './schema';
import type { IRArray } from './schema';

/** 规范化数组集合配置并生成稳定的布局结构输入 */
export const prepareArray = (source: IRArray): CanonicalArray => resolveArray(source);

/** 计算数组集合的尺寸贡献或单元格与索引标签的最终布局 */
export const layoutArray = (
  structure: CanonicalArray,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CellAnswer => {
  const context: CellRun = { context: base, request, ordinal: 0 };

  const {
    namespace: _namespace,
    type: _type,
    items,
    defaultCell,
    layout,
    index: indexOptions,
    label,
    ...scope
  } = structure;
  void _namespace;
  void _type;
  if (items.length === 0)
    return layoutCells([], { width: 0, height: 0, scope, decoration: { label, style: defaultCell?.style } }, context);

  const { direction, gap } = layout;
  const horizontal = direction === ArrayDirection.Row;
  const measured: Array<MeasuredCell> = [];
  let width = 0;
  let height = 0;

  for (const item of items) {
    const cell = measureCell(item, context, scope);
    measured.push(cell);
    width = Math.max(width, cell.width);
    height = Math.max(height, cell.height);
  }

  if (context.request.kind === 'contribution') {
    let hasIndices = false;
    let indexStripSize = 0;
    if (indexOptions) {
      const indexAxis = horizontal ? 'y' : 'x';
      for (let index = 0; index < items.length; index++) {
        const size = measureCollectionIndexSize(indexOptions, index, indexAxis, scope, context);
        if (size === undefined) continue;
        hasIndices = true;
        indexStripSize = Math.max(indexStripSize, size);
      }
    }
    const offset = hasIndices ? indexStripSize + gap : 0;
    let cursor = 0;
    for (const value of measured) {
      const cellWidth =
        typeof value.cell.layout.width === 'number' || value.cell.layout.width === 'content' ? value.width : width;
      const cellHeight = typeof value.cell.layout.height === 'number' ? value.height : height;
      cursor += (horizontal ? cellWidth : cellHeight) + gap;
    }
    return layoutCells(
      [],
      {
        width: horizontal ? cursor - gap : width + offset,
        height: horizontal ? height + offset : cursor - gap,
        scope,
      },
      context,
    );
  }

  const indices: Array<SelectedCellContent | undefined> = [];
  let hasIndices = false;
  let indexWidth = 0;
  let indexHeight = 0;
  if (indexOptions) {
    for (let index = 0; index < items.length; index++) {
      const result = measureCollectionIndex(indexOptions, index, scope, context);
      if (result === undefined) {
        indices.push(undefined);
        continue;
      }

      hasIndices = true;
      indices.push(result);
      indexWidth = Math.max(indexWidth, result.slotSize.width);
      indexHeight = Math.max(indexHeight, result.slotSize.height);
    }
  }

  const offset = hasIndices ? (horizontal ? indexHeight : indexWidth) + gap : 0;
  const isBefore = indexOptions && indexOptions.position === ArrayIndexPosition.Before;
  const cellOffset = isBefore ? offset : 0;
  const indexOffset = isBefore ? 0 : (horizontal ? height : width) + gap;
  const extra: Array<CellExtra> = [];
  let cursor = 0;
  const cells: Array<CellPlacement> = [];

  for (let index = 0; index < measured.length; index++) {
    const value = measured[index];
    const cellWidth =
      typeof value.cell.layout.width === 'number' || value.cell.layout.width === 'content' ? value.width : width;
    const cellHeight = typeof value.cell.layout.height === 'number' ? value.height : height;
    const placed: CellPlacement = {
      measured: value,
      x: horizontal ? cursor : cellOffset,
      y: horizontal ? cellOffset : cursor,
      width: cellWidth,
      height: cellHeight,
      role: 'array-cell',
    };

    const indexResult = indices[index];
    if (indexResult !== undefined)
      extra.push({
        layout: indexResult.selected,
        environment: {
          transforms: [
            {
              kind: 'translate',
              x:
                (horizontal ? cursor + cellWidth / 2 : indexOffset + indexWidth / 2) -
                indexResult.slotSize.width / 2 -
                indexResult.allocationBounds.x,
              y:
                (horizontal ? indexOffset + indexHeight / 2 : cursor + cellHeight / 2) -
                indexResult.slotSize.height / 2 -
                indexResult.allocationBounds.y,
            },
          ],
        },
      });

    cursor += (horizontal ? cellWidth : cellHeight) + gap;
    cells.push(placed);
  }

  return layoutCells(
    cells,
    {
      width: horizontal ? cursor - gap : width + offset,
      height: horizontal ? height + offset : cursor - gap,
      scope,
      extra,
      decoration: { label, style: defaultCell?.style },
    },
    context,
  );
};
