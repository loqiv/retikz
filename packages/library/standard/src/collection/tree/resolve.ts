import { mergeGraphicStyle } from '@retikz/core';
import type { CompositeCompileScopeProperties, IRNode, IRPath } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';
import type { output } from 'zod';

import { mergeCollectionStyle } from '../style';
import { TreeLayoutSchema, TreeNodeDefaultsSchema, TreeConnectionDefaultsSchema } from './schema';
import type { IRTree, IRTreeConnection, IRTreeItem } from './schema';

const DEFAULT_CONNECTION = TreeConnectionDefaultsSchema.options[0].parse({ path: { style: {} } });
const DEFAULT_NODE = TreeNodeDefaultsSchema.parse({ style: {}, layout: {} });
const DEFAULT_LAYOUT = TreeLayoutSchema.parse({});

/** 合并全局与局部覆盖并补齐默认值后的树父子连线配置 */
export type CanonicalTreeConnection = {
  /** 连线路由方式，支持直线、两段直角折线与三段折线 */
  route: 'straight' | '-|' | '|-' | '-|-' | '|-|';
  /** 三段折线中间转折段的位置比例，仅在 `route` 为 `'-|-'` 或 `'|-|'` 时有效 */
  fraction?: number;
  /** 已补齐默认描边、填充与标记列表的非结构路径属性 */
  path: Omit<IRPath, 'type' | 'id' | 'children' | 'kind' | 'kindOptions'>;
};

/** 解析后的规范化树节点，供子树测量与排布阶段消费 */
export type CanonicalTreeItem = {
  /** 已合并默认配置、可直接交由核心渲染的节点声明 */
  node: IRNode;
  /** 从父节点指向当前节点的连线配置，`false` 表示隐藏该连线，根节点不会绘制入边 */
  connection: CanonicalTreeConnection | false;
  /** 有序子节点列表，保留原始 `null` 空占位槽 */
  children: Array<CanonicalTreeItem | null>;
};

/** 解析后的规范化树模型，已完成递归节点展开、连线继承与布局默认值补齐 */
export type CanonicalTree = {
  /** 规范化后的根节点；为 `null` 时表示空树 */
  root: CanonicalTreeItem | null;
  /** 用于测量 `null` 空占位槽尺寸的默认空节点 */
  emptyNode: IRNode;
  /** 透传给树外层容器的作用域属性 */
  scope: CompositeCompileScopeProperties;
  /** 树整体的外层装饰标签 */
  label: IRNode['label'];
  /** 补齐默认值后的生长方向、相邻层级间距与兄弟子树间距 */
  layout: output<typeof TreeLayoutSchema>;
};

/** 合并树级默认连线与节点局部连线覆盖并补齐默认外观，返回 `false` 表示不绘制；切换路由类型或非三段折线时不继承父级 `fraction` */
const resolveConnection = (
  root: IRTreeConnection | false | undefined,
  local?: IRTreeConnection | false,
): CanonicalTreeConnection | false => {
  if (local === false || (local === undefined && root === false)) return false;
  const parent = root === false ? undefined : root;
  const route = local?.route ?? parent?.route;
  const path = {
    ...parent?.path,
    ...local?.path,
    style: mergeGraphicStyle(parent?.path?.style, local?.path?.style),
    marks: local?.path?.marks ?? parent?.path?.marks,
  };
  const fraction =
    route === '-|-' || route === '|-|'
      ? (local?.fraction ??
        (local?.route === undefined || local.route === parent?.route ? parent?.fraction : undefined))
      : undefined;
  const resolvedPath = {
    ...path,
    style: {
      ...path.style,
      stroke: path.style.stroke ?? DEFAULT_CONNECTION.path.style.stroke,
      strokeWidth: path.style.strokeWidth ?? DEFAULT_CONNECTION.path.style.strokeWidth,
      fill: path.style.fill ?? DEFAULT_CONNECTION.path.style.fill,
    },
    marks: path.marks ?? [...DEFAULT_CONNECTION.path.marks],
  };
  return route === '-|-' || route === '|-|'
    ? { route, path: resolvedPath, ...(fraction === undefined ? {} : { fraction }) }
    : { route: route ?? DEFAULT_CONNECTION.route, path: resolvedPath };
};

/** 将树声明递归解析为规范化树模型，统一转换纯文本与对象节点，合并节点样式及连线配置，同时保留 `null` 空子槽与显式节点 `id` */
export const resolveTree = (source: IRTree): CanonicalTree => {
  const { root, defaultNode: node, defaultConnection: connection, layout, label, namespace, type, ...scope } = source;
  void namespace;
  void type;
  const createTreeNode = (item?: Exclude<IRTreeItem, string>): IRNode => {
    const style = mergeCollectionStyle(node?.style, item?.node?.style);
    const nodeLayout = mergeDefinedProperties([node?.layout ?? {}, item?.node?.layout ?? {}]);
    return {
      type: 'node',
      ...(item?.id === undefined ? {} : { id: item.id }),
      shape: item?.node?.shape ?? node?.shape ?? DEFAULT_NODE.shape,
      style: {
        ...style,
        stroke: style.stroke ?? DEFAULT_NODE.style.stroke,
        strokeWidth: style.strokeWidth ?? DEFAULT_NODE.style.strokeWidth,
        fill: style.fill ?? DEFAULT_NODE.style.fill,
      },
      layout: {
        ...nodeLayout,
        minimumSize: nodeLayout.minimumSize ?? DEFAULT_NODE.layout.minimumSize,
        padding: nodeLayout.padding ?? DEFAULT_NODE.layout.padding,
        margin: nodeLayout.margin ?? DEFAULT_NODE.layout.margin,
      },
      ...(item?.content === undefined || item.content === '' ? {} : { text: item.content }),
    };
  };
  const explicit = (item: IRTreeItem | null): CanonicalTreeItem | null => {
    if (item === null) return null;
    const branch = typeof item === 'string' ? { content: item } : item;
    return {
      node: createTreeNode(branch),
      connection: resolveConnection(connection, branch.connection),
      children: (branch.children ?? []).map(explicit),
    };
  };
  return {
    root: explicit(root),
    emptyNode: createTreeNode(),
    layout: {
      direction: layout?.direction ?? DEFAULT_LAYOUT.direction,
      levelGap: layout?.levelGap ?? DEFAULT_LAYOUT.levelGap,
      siblingGap: layout?.siblingGap ?? DEFAULT_LAYOUT.siblingGap,
    },
    scope,
    label,
  };
};
