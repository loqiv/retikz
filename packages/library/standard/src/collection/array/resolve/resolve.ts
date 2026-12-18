import { expandLinearCells, resolveCell } from '../../_cell/resolve';
import { resolveCollectionIndex } from '../../_index';
import { ArrayCellIdMode, ArraySchema, ArrayLayoutSchema } from '../schema';
import type { IRArray } from '../schema';
import type { CanonicalArray } from './types';

const DEFAULT_CELL_ID_MODE = ArraySchema.options[0].shape.cellIdMode.parse(undefined);
const DEFAULT_INDEX = ArraySchema.options[0].shape.index.parse(undefined);

const DEFAULT_LAYOUT = ArrayLayoutSchema.parse({});

/** 将数组源声明规范化为完整的编译输入模型，展开 `items`/`data`/`skeleton` 并补齐布局、索引带及单元格默认样式；按 `cellIdMode` 派生字符串或 `${id}-${index}` 标识并将原标识存入 `aliasIds` */
export const resolveArray = (source: IRArray): CanonicalArray => {
  const { data, items, skeleton, cellIdMode = DEFAULT_CELL_ID_MODE, dataExpand, ...input } = source;
  const { defaultCell, id: sourceId, layout, index = DEFAULT_INDEX } = input;
  const cells =
    items ??
    expandLinearCells(
      data !== undefined ? { data, dataExpand } : { skeleton },
      defaultCell?.layout?.width === 'content',
    );

  return {
    ...input,
    items: cells.map((cell, cellIndex) => {
      const resolved = resolveCell(
        typeof cell === 'string'
          ? { content: cell, ...(cellIdMode === ArrayCellIdMode.String ? { id: cell } : {}) }
          : cell,
        {
          contentPath: items === undefined ? undefined : ['items', cellIndex, 'content'],
          overallStyle: defaultCell?.style,
          overallLayout: defaultCell?.layout,
        },
      );
      if (cellIdMode !== ArrayCellIdMode.Index) return resolved;

      const id = `${sourceId}-${cellIndex}`;

      return {
        ...resolved,
        id,
        ...(resolved.id === undefined || resolved.id === id ? {} : { aliasIds: [resolved.id] }),
      };
    }),
    layout: {
      ...layout,
      direction: layout?.direction ?? DEFAULT_LAYOUT.direction,
      gap: layout?.gap ?? DEFAULT_LAYOUT.gap,
    },
    index: resolveCollectionIndex(index, defaultCell?.style),
  };
};
