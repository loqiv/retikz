import { expandLinearCells, resolveCell } from '../../_cell/resolve';
import { resolveCollectionIndex } from '../../_index';
import { ArrayCellIdMode, ArraySchema, ArrayLayoutSchema } from '../schema';
import type { IRArray } from '../schema';
import type { CanonicalArray } from './types';

const DEFAULT_CELL_ID_MODE = ArraySchema.options[0].shape.cellIdMode.parse(undefined);
const DEFAULT_INDEX = ArraySchema.options[0].shape.index.parse(undefined);

const DEFAULT_LAYOUT = ArrayLayoutSchema.parse({});

/**
 * 将数组源声明规范化为完整的编译输入模型
 * @description 会统一展开 `items`、`data` 或 `skeleton` 三种互斥内容来源，并补齐布局、索引带及每个单元格的默认样式与标识。当 `cellIdMode` 为 `ArrayCellIdMode.String` 时，字符串项会同时将文本作为单元格标识；当 `cellIdMode` 为 `ArrayCellIdMode.Index` 时，直属单元格会按 `${id}-${index}` 派生标识，并将原有显式标识保留到 `aliasIds`
 * @param source 原始数组声明，包含显式单元格、JSON 数据或示意骨架之一
 * @returns 已完成内容展开、默认值补齐与样式继承的规范化数组模型
 */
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
