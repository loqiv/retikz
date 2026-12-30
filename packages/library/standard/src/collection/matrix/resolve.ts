import type { CanonicalSpacingScale } from '@retikz/core';

import { createDataCell, DEFAULT_DATA_EXPAND } from '../_cell/data';
import { resolveCell } from '../_cell/resolve';
import type { CanonicalCell } from '../_cell/resolve';
import type { IRCell } from '../_cell/schema';
import { resolveCollectionIndex } from '../_index';
import type { CanonicalCollectionIndex } from '../_index';
import { MatrixLayoutSchema, MatrixSchema } from './schema';
import type { IRMatrix } from './schema';

const DEFAULT_CELL_ID_MODE = MatrixSchema.options[0].shape.cellIdMode.parse(undefined);
const DEFAULT_INDEX = MatrixSchema.options[0].shape.index.parse(undefined);
const DEFAULT_GAP = MatrixLayoutSchema.shape.gap.parse(undefined);

/** 解析后的规范化矩阵模型，已完成数据源展开、单元格样式继承与默认布局间距补齐，供矩阵编译管线消费 */
export type CanonicalMatrix = Omit<
  IRMatrix,
  'items' | 'data' | 'skeleton' | 'dataExpand' | 'cellIdMode' | 'layout' | 'index'
> & {
  /** 按原始行列顺序排列的规范化二维单元格数组，已合并 `defaultCell` 的样式与布局继承 */
  items: Array<Array<CanonicalCell>>;
  /** 已展开为明确行间距与列间距的矩阵布局配置 */
  layout: NonNullable<IRMatrix['layout']> & {
    /** 行间距与列间距的数值配置 */
    gap: {
      /** 相邻两行单元格之间的间距 */
      row: number;
      /** 相邻两列单元格之间的间距 */
      column: number;
    };
  };
  /** 规范化后的行索引与列索引配置，任一轴为 `false` 表示不显示该轴索引 */
  index: {
    /** 行索引配置，`false` 表示隐藏行索引 */
    row: CanonicalCollectionIndex;
    /** 列索引配置，`false` 表示隐藏列索引 */
    column: CanonicalCollectionIndex;
  };
};

/** 将矩阵声明解析为规范化模型，展开显式单元格、JSON 数据或骨架输入，补齐默认行列间距与索引配置，并按 `cellIdMode` 处理单元格标识与别名 */
export const resolveMatrix = (source: IRMatrix, spacing?: CanonicalSpacingScale): CanonicalMatrix => {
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
          ...(spacing === undefined ? {} : { spacing }),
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
