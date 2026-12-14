import type { JsonValue } from '@retikz/foundation';
import type { input } from 'zod';

import { createDataCell, DEFAULT_DATA_EXPAND } from '../data';
import type { DataExpandSchema } from '../data';
import type { IRCell, LinearCellSkeletonSchema } from '../schema';
import { CollectionArrowSchema, OpenBorderSchema, OperationArrowSchema } from '../schema';

const DEFAULT_BORDER_STYLE = OpenBorderSchema.shape.style.unwrap().parse({});

const DEFAULT_ARROWS = CollectionArrowSchema.parse(undefined);
const DEFAULT_ARROW = OperationArrowSchema.parse(undefined);

/** 展开双向开关，独立指定箭头时只补齐缺省的一侧 */
export const resolveCollectionArrows = (arrow: input<typeof CollectionArrowSchema> = DEFAULT_ARROWS) =>
  typeof arrow === 'boolean'
    ? { input: arrow, output: arrow }
    : { input: arrow.input ?? DEFAULT_ARROW, output: arrow.output ?? DEFAULT_ARROW };

/** 补全线性集合的开口边框和操作箭头共用的路径外观 */
export const resolveOpenBorderStyle = (style: input<typeof OpenBorderSchema>['style']) => ({
  ...style,
  stroke: style?.stroke ?? DEFAULT_BORDER_STYLE.stroke,
  strokeWidth: style?.strokeWidth ?? DEFAULT_BORDER_STYLE.strokeWidth,
  fill: style?.fill ?? DEFAULT_BORDER_STYLE.fill,
});

/**
 * 将一维集合的数据源或骨架配置展开为单元格列表
 * @description 传入 `data` 时，按 `dataExpand` 逐项将 JSON 值转换为单元格（未提供 `dataExpand` 时采用 `DataExpandSchema` 的默认策略 `true`）。
 * 传入 `skeleton` 时，若提供 `labels` 则按顺序生成文本格（空字符串视为空格），否则按 `count` 生成对应数量的空格
 * @param source 一维集合的数据输入或骨架占位输入（两者互斥）
 * @param inheritContentWidth 展开 `data` 时是否向自动生成的嵌套数组传递按内容定宽策略；默认为 `false`
 * @returns 按顺序展开得到的稀疏单元格数组
 */
export const expandLinearCells = (
  source:
    | { data: ReadonlyArray<JsonValue>; dataExpand?: input<typeof DataExpandSchema>; skeleton?: never }
    | { data?: never; dataExpand?: never; skeleton: input<typeof LinearCellSkeletonSchema> },
  inheritContentWidth = false,
): Array<IRCell> => {
  if (source.data !== undefined) {
    const expansion = source.dataExpand ?? DEFAULT_DATA_EXPAND;
    return source.data.map(value => createDataCell(value, expansion, inheritContentWidth));
  }

  const { skeleton } = source;
  return skeleton.labels !== undefined
    ? skeleton.labels.map(content => (content === '' ? {} : { content }))
    : Array.from({ length: skeleton.count }, () => ({}));
};
