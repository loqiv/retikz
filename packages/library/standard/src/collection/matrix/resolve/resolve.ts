import { createDataCell, DEFAULT_DATA_EXPAND } from '../../_cell/data';
import { resolveCell } from '../../_cell/resolve';
import type { IRCell } from '../../_cell/schema';
import { resolveCollectionIndex } from '../../_index';
import { MatrixLayoutSchema, MatrixSchema } from '../schema';
import type { IRMatrix } from '../schema';
import type { CanonicalMatrix } from './types';

const DEFAULT_CELL_ID_MODE = MatrixSchema.options[0].shape.cellIdMode.parse(undefined);
const DEFAULT_INDEX = MatrixSchema.options[0].shape.index.parse(undefined);

const DEFAULT_GAP = MatrixLayoutSchema.shape.gap.parse(undefined);

/**
 * 将矩阵声明解析为规范化矩阵模型，统一展开显式单元格、JSON 数据或骨架输入，补齐默认行列间距与索引配置，并按 `cellIdMode` 处理单元格标识与别名
 * @param source 矩阵组件的声明对象
 * @returns 规范化后的矩阵模型，原始输入对象保持不变
 */
export const resolveMatrix = (source: IRMatrix): CanonicalMatrix => {
  const {
    items,
    data,
    skeleton,
    dataExpand,
    cellIdMode = DEFAULT_CELL_ID_MODE,
    index = DEFAULT_INDEX,
    layout,
    ...input
  } = source;
  const { defaultCell, id: sourceId } = input;
  const expansion = dataExpand ?? DEFAULT_DATA_EXPAND;
  const rows: Array<Array<string | IRCell>> =
    skeleton !== undefined
      ? skeleton.labels !== undefined
        ? skeleton.labels.map(row => row.map(content => (content === '' ? {} : { content })))
        : skeleton.rows === 0 || skeleton.columns === 0
          ? []
          : Array.from({ length: skeleton.rows }, () => Array.from({ length: skeleton.columns }, () => ({})))
      : data !== undefined
        ? data.map(row => row.map(value => createDataCell(value, expansion)))
        : items;

  const gap = layout?.gap ?? DEFAULT_GAP;
  const axes = index === true ? { row: true, column: true } : index || {};

  return {
    ...input,
    items: rows.map((row, r) =>
      row.map((cell, c) => {
        const resolved = resolveCell(cell, {
          contentPath: items === undefined ? undefined : ['items', r, c, 'content'],
          overallStyle: defaultCell?.style,
          overallLayout: defaultCell?.layout,
        });
        if (cellIdMode !== 'index') return resolved;

        const id = `${sourceId}-${r}-${c}`;

        return {
          ...resolved,
          id,
          ...(resolved.id === undefined || resolved.id === id ? {} : { aliasIds: [resolved.id] }),
        };
      }),
    ),
    layout: { ...layout, gap: typeof gap === 'number' ? { row: gap, column: gap } : gap },
    index: {
      row: resolveCollectionIndex(axes.row, defaultCell?.style),
      column: resolveCollectionIndex(axes.column, defaultCell?.style),
    },
  };
};
