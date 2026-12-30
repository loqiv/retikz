import type { IRPath, CanonicalSpacingScale } from '@retikz/core';
import { resolveBoxSpacing } from '@retikz/core';
import type { output } from 'zod';

import type { CanonicalCell } from '../_cell/resolve';
import { expandLinearCells, resolveCell, resolveCollectionArrows, resolveOpenBorderStyle } from '../_cell/resolve';
import type { IRQueue } from './schema';
import { QueueLayoutSchema, QueueSchema } from './schema';

const DEFAULT_BORDER = QueueSchema.options[0].shape.border.parse(undefined);

const DEFAULT_PADDING = QueueSchema.options[0].shape.padding.parse(undefined);

const DEFAULT_LAYOUT = QueueLayoutSchema.parse({});

/** 解析后的规范化队列模型，已完成数据源展开、单元格样式继承与边框默认外观补齐，供队列编译管线消费 */
export type CanonicalQueue = Omit<
  IRQueue,
  'items' | 'data' | 'skeleton' | 'dataExpand' | 'layout' | 'padding' | 'border' | 'arrow'
> & {
  /** 按队首到队尾顺序展开并完成 `defaultCell` 样式与布局继承的规范化单元格列表 */
  items: Array<CanonicalCell>;
  /** 补齐默认值后的队列排列方向与单元格间距 */
  layout: output<typeof QueueLayoutSchema>;
  /** 解析为四边数值的容器内边距，边框隐藏时依然保留 */
  padding: ReturnType<typeof resolveBoxSpacing>;
  /** 分别补齐的入向与出向箭头配置 */
  arrow: ReturnType<typeof resolveCollectionArrows>;
  /** 补齐默认描边与填充后的两端开放边框路径属性；为 `undefined` 时隐藏边框 */
  border?: Omit<IRPath, 'type' | 'id' | 'children' | 'kind' | 'kindOptions'>;
};

/** 将队列声明解析为规范化队列模型，展开显式单元格、JSON 数据或骨架输入，合并单元格默认样式并补齐布局、内边距与边框默认值 */
export const resolveQueue = (source: IRQueue, spacing?: CanonicalSpacingScale): CanonicalQueue => {
  const { items, data, dataExpand, skeleton, layout, border = DEFAULT_BORDER, padding, ...common } = source;
  const { defaultCell } = common;
  const borderOptions = typeof border === 'object' ? border : {};
  const cells = items ?? expandLinearCells(data !== undefined ? { data, dataExpand } : { skeleton });

  return {
    ...common,
    arrow: resolveCollectionArrows(common.arrow),
    items: cells.map((cell, index) =>
      resolveCell(cell, {
        contentPath: items === undefined ? undefined : ['items', index, 'content'],
        overallStyle: defaultCell?.style,
        overallLayout: defaultCell?.layout,
        ...(spacing === undefined ? {} : { spacing }),
      }),
    ),
    layout: {
      direction: layout?.direction ?? DEFAULT_LAYOUT.direction,
      gap: layout?.gap ?? DEFAULT_LAYOUT.gap,
    },
    padding: resolveBoxSpacing(padding ?? DEFAULT_PADDING, 0, spacing),
    ...(border === false ? {} : { border: { ...borderOptions, style: resolveOpenBorderStyle(borderOptions.style) } }),
  };
};
