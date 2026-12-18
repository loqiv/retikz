import type { CompositeLayoutContext, CompositeLayoutRequest } from '@retikz/core';

import { layoutCells, measureCell } from '../_cell';
import type { CellAnswer, CellPlacement, CellRun } from '../_cell';
import type { CanonicalMap } from './resolve';
import { resolveMap } from './resolve';
import type { IRMap } from './schema';

/** 规范化键值映射集合配置并生成稳定的布局结构输入 */
export const prepareMap = (source: IRMap): CanonicalMap => resolveMap(source);

/** 计算键值映射集合的尺寸贡献或双列键值单元格布局 */
export const layoutMap = (
  structure: CanonicalMap,
  request: CompositeLayoutRequest,
  base: CompositeLayoutContext,
): CellAnswer => {
  const context: CellRun = { context: base, request, ordinal: 0 };

  const { namespace: _namespace, type: _type, entries, defaultCell, layout, label, ...scope } = structure;
  void _namespace;
  void _type;
  if (entries.length === 0)
    return layoutCells([], { width: 0, height: 0, scope, decoration: { label, style: defaultCell?.style } }, context);

  const measured = entries.flatMap(entry => [entry.key, entry.value]).map(cell => measureCell(cell, context, scope));
  const { keyWidth, valueWidth } = measured.reduce(
    (widths, cell, index) => {
      if (index % 2 === 0) widths.keyWidth = Math.max(widths.keyWidth, cell.width);
      else widths.valueWidth = Math.max(widths.valueWidth, cell.width);
      return widths;
    },
    { keyWidth: 0, valueWidth: 0 },
  );
  if (context.request.kind === 'contribution') {
    let totalHeight = 0;
    for (let index = 0; index < entries.length; index++) {
      totalHeight += Math.max(measured[index * 2].height, measured[index * 2 + 1].height) + layout.gap.row;
    }
    return layoutCells(
      [],
      { width: keyWidth + layout.gap.column + valueWidth, height: totalHeight - layout.gap.row, scope },
      context,
    );
  }
  const cells: Array<CellPlacement> = [];
  let y = 0;

  for (let index = 0; index < entries.length; index++) {
    const key = measured[index * 2];
    const value = measured[index * 2 + 1];
    const height = Math.max(key.height, value.height);
    cells.push({
      measured: key,
      x: 0,
      y,
      width: typeof key.cell.layout.width === 'number' ? key.width : keyWidth,
      height: typeof key.cell.layout.height === 'number' ? key.height : height,
      role: 'map-key',
    });
    cells.push({
      measured: value,
      x: keyWidth + layout.gap.column,
      y,
      width: typeof value.cell.layout.width === 'number' ? value.width : valueWidth,
      height: typeof value.cell.layout.height === 'number' ? value.height : height,
      role: 'map-value',
    });
    y += height + layout.gap.row;
  }

  return layoutCells(
    cells,
    {
      width: keyWidth + layout.gap.column + valueWidth,
      height: y - layout.gap.row,
      scope,
      decoration: { label, style: defaultCell?.style },
    },
    context,
  );
};
