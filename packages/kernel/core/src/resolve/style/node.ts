import { mergeDefinedProperties } from '@retikz/foundation';

import type { IRNode, IRNodeStyle } from '../../schemas';
import { mergeFont, mergeGraphicStyle } from './merge';
import type { MergedStyleDefaults } from './types';

/** 将生效默认样式通道与节点自身配置按字段正交合并；`style.color` 作为上下文混色主色与缺省回退，不隐式清空低层已设定的 `fill`/`stroke`/`textColor` */
export const mergeNodeStyle = (node: IRNode, scopeDefaults: MergedStyleDefaults): IRNode => {
  const defaults = scopeDefaults.node;
  if (defaults === undefined) {
    return {
      ...node,
      style: node.style ?? {},
      layout: node.layout ?? {},
    };
  }
  let style: IRNodeStyle;
  if (node.style === undefined) {
    style = defaults.style;
  } else {
    style = mergeGraphicStyle<IRNodeStyle>(defaults.style, node.style);
    const font = mergeFont(defaults.style.font, node.style.font);
    if (font !== undefined) style.font = font;
  }
  const layout = node.layout === undefined ? defaults.layout : mergeDefinedProperties([defaults.layout, node.layout]);
  const base = Object.keys(defaults.geometry).length === 0 ? node : mergeDefinedProperties([defaults.geometry, node]);

  return {
    ...base,
    type: node.type,
    position: node.position,
    style,
    layout,
  };
};
