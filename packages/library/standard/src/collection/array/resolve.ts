import type { CanonicalSpacingScale } from '@retikz/core';

import { expandLinearCells, resolveCell } from '../_cell/resolve';
import type { CanonicalCell } from '../_cell/resolve';
import { resolveCollectionIndex } from '../_index';
import type { CanonicalCollectionIndex } from '../_index';
import { ArrayCellIdMode, ArraySchema, ArrayLayoutSchema } from './schema';
import type { IRArray } from './schema';

const DEFAULT_CELL_ID_MODE = ArraySchema.options[0].shape.cellIdMode.parse(undefined);
const DEFAULT_INDEX = ArraySchema.options[0].shape.index.parse(undefined);
const DEFAULT_LAYOUT = ArrayLayoutSchema.parse({});

/** 已完成输入展开、默认值补齐与单元格样式继承的数组规范化模型，供编译阶段直接测量与排布 */
export type CanonicalArray = Omit<
  IRArray,
  'data' | 'items' | 'layout' | 'index' | 'cellIdMode' | 'dataExpand' | 'skeleton'
> & {
  /** 按声明顺序展开并完成样式与布局继承的单元格列表 */
  items: Array<CanonicalCell>;
  /** 已补齐默认排列方向与间距的数组单轴布局配置 */
  layout: NonNullable<IRArray['layout']> & {
    /** 单元格沿水平行或垂直列排列的最终方向 */
    direction: 'row' | 'column';
    /** 相邻单元格之间以及单元格与索引带之间的净间距 */
    gap: number;
  };
  /** 已解析的索引带配置；为 `false` 时隐藏索引，否则包含最终位置、编号或标签与文本样式 */
  index: CanonicalCollectionIndex;
};

/** 将数组源声明规范化为完整的编译输入模型，展开 `items`/`data`/`skeleton` 并补齐布局、索引带及单元格默认样式；按 `cellIdMode` 派生字符串或 `${id}-${index}` 标识并将原标识存入 `aliasIds` */
export const resolveArray = (source: IRArray, spacing?: CanonicalSpacingScale): CanonicalArray => {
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
          ...(spacing === undefined ? {} : { spacing }),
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
