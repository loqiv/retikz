import { toSafeSvgToken } from './safe-token';
import type { SvgNode } from './types';

const fillAttrs = new Set(['d', 'fill', 'fill-opacity', 'fill-rule', 'opacity']);

/** 仅在独立导出的描述树中共享匿名填充路径；绘制属性留在实例，资源和动画节点不参与。 */
export const shareSvgPaths = (root: SvgNode, idPrefix: string): void => {
  const instances = new Map<string, Array<SvgNode>>();
  const visit = (node: SvgNode): void => {
    if (node.tag === 'svg' || node.tag === 'g') {
      for (const child of node.children ?? []) {
        if (typeof child !== 'string') visit(child);
      }
      return;
    }
    const { d } = node.attrs;
    if (node.tag !== 'path' || !d || node.children?.length || !Object.keys(node.attrs).every(key => fillAttrs.has(key)))
      return;
    if (node.style && !Object.keys(node.style).every(key => key === 'fill')) return;
    const group = instances.get(d);
    if (group) group.push(node);
    else instances.set(d, [node]);
  };
  visit(root);

  const prefix = toSafeSvgToken(idPrefix);
  const children = root.children ?? [];
  let defs = children.find((node): node is SvgNode => typeof node !== 'string' && node.tag === 'defs');
  let index = 0;
  for (const [d, nodes] of instances) {
    if (nodes.length < 2) continue;
    const id = `retikz-path-${prefix}-${index}`;
    const saved = nodes.length * (`<path d="${d}" />`.length - `<use href="#${id}" />`.length);
    if (saved <= `<path id="${id}" d="${d}" />`.length + (defs ? 0 : '<defs></defs>'.length)) continue;
    if (!defs) {
      defs = { tag: 'defs', attrs: {}, children: [] };
      const first = children[0];
      const afterStyle = typeof first === 'object' && first.tag === 'style';
      children.splice(afterStyle ? 1 : 0, 0, defs);
    }
    (defs.children ??= []).push({ tag: 'path', attrs: { id, d } });
    for (const node of nodes) {
      node.tag = 'use';
      delete node.attrs.d;
      node.attrs.href = `#${id}`;
    }
    index++;
  }
};
