import { createDataCell, DEFAULT_DATA_EXPAND } from '../../_cell/data';
import { resolveCell } from '../../_cell/resolve';
import type { IRMap } from '../schema';
import { MapLayoutSchema } from '../schema';
import type { CanonicalMap } from './types';

const DEFAULT_GAP = MapLayoutSchema.shape.gap.parse(undefined);

/** 将键值映射源声明规范化为完整编译模型，展开 `entries`/`data`/`skeleton` 并按整体、键值角色与单元格优先级合并样式布局，同时将间距归一化为 `{ row, column }` */
export const resolveMap = (source: IRMap): CanonicalMap => {
  const { data, entries, skeleton, dataExpand, ...input } = source;
  const { defaultCell, layout: sourceLayout } = input;
  const expansion = dataExpand ?? DEFAULT_DATA_EXPAND;
  const cells =
    skeleton !== undefined
      ? skeleton.keys.map(key => ({ key, value: {} }))
      : data === undefined
        ? entries
        : Object.entries(data).map(([key, value]) => ({
            key,
            value: createDataCell(value, expansion),
          }));
  const { style, layout, key, value } = defaultCell ?? {};
  const gap = sourceLayout?.gap ?? DEFAULT_GAP;

  return {
    ...input,
    entries: cells.map((entry, index) => ({
      key: resolveCell(entry.key, {
        contentPath: entries === undefined ? undefined : ['entries', index, 'key', 'content'],
        overallStyle: style,
        overallLayout: layout,
        roleStyle: key?.style,
        roleLayout: key?.layout,
        isKey: true,
      }),
      value: resolveCell(entry.value, {
        contentPath: entries === undefined ? undefined : ['entries', index, 'value', 'content'],
        overallStyle: style,
        overallLayout: layout,
        roleStyle: value?.style,
        roleLayout: value?.layout,
      }),
    })),
    layout: { ...sourceLayout, gap: typeof gap === 'number' ? { row: gap, column: gap } : gap },
  };
};
