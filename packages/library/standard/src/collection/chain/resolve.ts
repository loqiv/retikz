import type { CanonicalSpacingScale } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';
import type { PropertyPath } from '@retikz/foundation';
import type { output } from 'zod';

import { createDataCell, DEFAULT_DATA_EXPAND } from '../_cell/data';
import { resolveCell } from '../_cell/resolve';
import type { CanonicalCell } from '../_cell/resolve';
import { ChainLayoutSchema, ChainConnectionSchema } from './schema';
import type { ChainParallelLayoutSchema, IRChain, IRChainItem, IRChainConnection, IRChainSkeleton } from './schema';

const DEFAULT_ROUTE = ChainConnectionSchema.options[0].shape.route.parse(undefined);
const DEFAULT_LAYOUT = ChainLayoutSchema.parse({});

/** 已补齐所有默认值的链式串并联排布参数，包含主轴间距、分支间距、分支对齐方式、步骤对齐策略与短支路对齐方式 */
export type CanonicalChainLayout = output<typeof ChainParallelLayoutSchema>;

/** 已完成层级继承与默认值补齐的链式连接配置，供排布与连线生成阶段使用 */
export type CanonicalChainConnection = IRChainConnection & {
  /** 最终生效的连线路由方式（如 `'auto'`、`'straight'` 或折线类型） */
  route: NonNullable<IRChainConnection['route']>;
  /** 已合并父级配置并补齐默认描边与终点箭头的路径属性 */
  path: NonNullable<IRChainConnection['path']>;
};

/** 链式结构中已完成解析与层级继承的节点项，分为单个单元格与并行分支块两种形态 */
export type CanonicalChainItem =
  | {
      /** 节点判别字段，标识当前项为单个单元格 */
      kind: 'cell';

      /** 已完成默认样式与布局继承的规范化单元格 */
      cell: CanonicalCell;
    }
  | {
      /** 节点判别字段，标识当前项为并行分支块 */
      kind: 'parallel';
      /** 按交叉轴顺序排列的并行分支列表，每条分支内部为按顺序执行的节点序列 */
      branches: Array<Array<CanonicalChainItem>>;
      /** 当前并行块合并父级配置后的完整布局参数 */
      layout: CanonicalChainLayout;
      /** 当前并行块合并父级配置后的完整连线参数 */
      connection: CanonicalChainConnection;
    };

/** 链式复合组件规范化后的完整编译输入模型，保留串并联嵌套结构并补齐所有默认配置 */
export type CanonicalChain = {
  /** 保留串并联嵌套层次的已解析顶层步骤序列 */
  items: Array<CanonicalChainItem>;
  /** 根序列生效的完整布局参数 */
  layout: CanonicalChainLayout;
  /** 根序列生效的完整连接参数 */
  connection: CanonicalChainConnection;
  /** 链主轴在画布上的最终延展方向，支持向右或向下 */
  direction: 'right' | 'down';
};

/** 合并当前层级与父级连接配置并补齐默认路由、描边色与终点箭头；仅三段折线且未切换路由类型时继承父级 `fraction`，`path` 数组属性由子级整体替换 */
const resolveConnection = (
  source: IRChainConnection | undefined,
  parent?: CanonicalChainConnection,
): CanonicalChainConnection => {
  const route = source?.route ?? parent?.route ?? DEFAULT_ROUTE;
  const path: CanonicalChainConnection['path'] = {
    ...mergeDefinedProperties([parent?.path, source?.path]),
    style: { stroke: 'currentColor', ...mergeGraphicStyle(parent?.path.style, source?.path?.style) },
    arrow: source?.path?.arrow ?? parent?.path.arrow ?? { end: {} },
  };

  if (route === '-|-' || route === '|-|') {
    const fraction =
      source?.fraction ??
      (source?.route === undefined || source.route === parent?.route ? parent?.fraction : undefined);
    return { route, ...(fraction === undefined ? {} : { fraction }), path };
  }

  return { route, path };
};

/** 将链式复合组件源声明规范化为完整编译模型，展开 `items`/`data`/`skeleton` 并沿串并联树递归继承布局、连接与单元格样式 */
export const resolveChain = (source: IRChain, spacing?: CanonicalSpacingScale): CanonicalChain => {
  // 将骨架项递归转换为链项：空字符串转为空单元格，非空字符串保留为文本，分支对象展开为并行块
  const skeletonItems = (items: NonNullable<IRChainSkeleton['items']>): Array<IRChainItem> =>
    items.map(item =>
      typeof item === 'string'
        ? item === ''
          ? { kind: 'cell' }
          : item
        : { kind: 'parallel', branches: item.branches.map(branchItems => ({ items: skeletonItems(branchItems) })) },
    );

  const resolveLayout = (value: IRChain['layout']): CanonicalChainLayout => ({
    gap: value?.gap ?? DEFAULT_LAYOUT.gap,
    branchGap: value?.branchGap ?? DEFAULT_LAYOUT.branchGap,
    branchAlign: value?.branchAlign ?? DEFAULT_LAYOUT.branchAlign,
    spacing: value?.spacing ?? DEFAULT_LAYOUT.spacing,
    justify: value?.justify ?? DEFAULT_LAYOUT.justify,
  });
  const layout = resolveLayout(source.layout);

  const connection = resolveConnection(source.defaultConnection);
  const visit = (
    items: Array<IRChainItem>,
    parentLayout: CanonicalChainLayout,
    parentConnection: CanonicalChainConnection,
    path?: PropertyPath,
  ): Array<CanonicalChainItem> =>
    items.map((item, index) => {
      if (typeof item === 'string' || item.kind === 'cell')
        return {
          kind: 'cell',
          cell: resolveCell(item, {
            contentPath: path && [...path, index, 'content'],
            overallStyle: source.defaultCell?.style,
            overallLayout: source.defaultCell?.layout,
            ...(spacing === undefined ? {} : { spacing }),
          }),
        };

      const nestedLayout = resolveLayout(mergeDefinedProperties([parentLayout, item.layout]));
      const nestedConnection = resolveConnection(item.defaultConnection, parentConnection);

      return {
        kind: 'parallel',
        layout: nestedLayout,
        connection: nestedConnection,
        branches: item.branches.map((branch, b) =>
          visit(branch.items, nestedLayout, nestedConnection, path && [...path, index, 'branches', b, 'items']),
        ),
      };
    });

  const skeleton = source.skeleton;
  const items: Array<IRChainItem> =
    skeleton !== undefined
      ? skeleton.items !== undefined
        ? skeletonItems(skeleton.items)
        : skeleton.labels !== undefined
          ? skeletonItems(skeleton.labels)
          : Array.from({ length: skeleton.count }, () => ({ kind: 'cell' }))
      : source.data !== undefined
        ? source.data.map(value => ({
            kind: 'cell',
            ...createDataCell(value, source.dataExpand ?? DEFAULT_DATA_EXPAND),
          }))
        : source.items;

  return {
    items: visit(items, layout, connection, source.items === undefined ? undefined : ['items']),
    layout,
    connection,
    direction: source.layout?.direction ?? DEFAULT_LAYOUT.direction,
  };
};
