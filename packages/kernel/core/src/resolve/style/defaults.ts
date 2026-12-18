import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRScope, StyleChannel } from '../../schemas';
import { mergeArrowDefaults } from './arrow';
import { mergeNodeLabelDefaults, mergePathLabelDefaults } from './label';
import { mergeFont, mergeGraphicStyle } from './merge';
import type { MergedScopeDefaults } from './types';

/** 按 `reset` 清除指定通道继承后合并当前作用域与父级默认配置；未提供 `defaults` 时原样返回 `parent`，颜色保留至元素解析期确定 */
export const mergeScopeDefaults = (
  defaults: IRScope['defaults'],
  parent: MergedScopeDefaults = {},
): MergedScopeDefaults => {
  if (defaults === undefined) return parent;

  const { style, reset, node: nodeDefaults, path: pathDefaults } = defaults;
  // 判断 reset 是否要求停止继承当前通道的父级默认配置
  const cutsStyleChannel = (channel: StyleChannel): boolean =>
    reset === undefined || reset === false ? false : reset === true || reset.includes(channel);

  let node = cutsStyleChannel('node') ? undefined : parent.node;
  let path = cutsStyleChannel('path') ? undefined : parent.path;

  if (style !== undefined || nodeDefaults !== undefined) {
    const { style: nodeStyle, layout, label, ...geometry } = nodeDefaults ?? {};
    node = {
      geometry: mergeDefinedProperties([node?.geometry, geometry]),
      style: {
        ...mergeGraphicStyle(node?.style, style, nodeStyle),
        font: mergeFont(node?.style.font, nodeStyle?.font),
      },
      label: mergeNodeLabelDefaults(node?.label, label),
      layout: mergeDefinedProperties([node?.layout, layout]),
    };
  }

  if (style !== undefined || pathDefaults !== undefined) {
    const { style: pathStyle, label, arrow, ...geometry } = pathDefaults ?? {};
    path = {
      geometry: mergeDefinedProperties([path?.geometry, geometry]),
      style: mergeGraphicStyle(path?.style, style, pathStyle),
      label: mergePathLabelDefaults(path?.label, label),
      arrow: arrow === undefined ? path?.arrow : mergeArrowDefaults(path?.arrow ?? {}, arrow),
    };
  }

  return { node, path };
};
