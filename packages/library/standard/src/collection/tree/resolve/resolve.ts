import type { IRNode } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { mergeDefinedProperties } from '@retikz/foundation';

import { mergeCollectionStyle } from '../../style';
import { TreeLayoutSchema, TreeNodeDefaultsSchema, TreeConnectionDefaultsSchema } from '../schema';
import type { IRTree, IRTreeConnection, IRTreeItem } from '../schema';
import type { CanonicalTree, CanonicalTreeConnection, CanonicalTreeItem } from './types';

const DEFAULT_CONNECTION = TreeConnectionDefaultsSchema.options[0].parse({ path: { style: {} } });
const DEFAULT_NODE = TreeNodeDefaultsSchema.parse({ style: {}, layout: {} });

const DEFAULT_LAYOUT = TreeLayoutSchema.parse({});

/**
 * 合并树级别的默认连线配置与当前节点的局部连线覆盖，并补齐路径默认外观
 * @description 当节点将 `route` 切换为不同类型或非三段折线时，不继承父级配置的 `fraction`
 * @param root 树级别的默认连线配置，`false` 表示默认隐藏连线
 * @param local 当前节点的局部连线覆盖，`false` 表示隐藏当前入边
 * @returns 规范化后的连线配置，或 `false` 表示不绘制该连线
 */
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

/**
 * 将树声明递归解析为规范化树模型，统一转换纯文本叶节点与对象节点，合并全局与局部节点样式及连线配置，同时保留 `null` 空子槽与显式节点 `id`
 * @param source 树组件的声明对象
 * @returns 规范化后的树模型，供树布局编译管线直接测量与排布
 */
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
