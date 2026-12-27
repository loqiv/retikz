import type { ValueOf } from '@retikz/foundation';

import type { SvgNode } from '../_shared';

const GroupAttrKind = {
  Empty: 0,
  TransformOnly: 1,
  Other: 2,
} as const;

type GroupAttrKind = ValueOf<typeof GroupAttrKind>;

const classifyGroup = (node: SvgNode): GroupAttrKind => {
  if (node.style !== undefined) {
    for (const key in node.style) {
      if (node.style[key as keyof typeof node.style] !== undefined) return GroupAttrKind.Other;
    }
  }

  let hasTransform = false;
  for (const key in node.attrs) {
    const value = node.attrs[key as keyof typeof node.attrs];
    if (value === undefined) continue;
    if (key === 'transform') hasTransform = true;
    else return GroupAttrKind.Other;
  }

  return hasTransform ? GroupAttrKind.TransformOnly : GroupAttrKind.Empty;
};

const collectOptimizedChildren = (nodes: ReadonlyArray<SvgNode | string>, target: Array<SvgNode | string>): void => {
  for (const node of nodes) {
    if (typeof node === 'string' || node.tag !== 'g') {
      target.push(node);
      continue;
    }

    const kind = classifyGroup(node);
    if (kind === GroupAttrKind.Empty) {
      if (node.children !== undefined && node.children.length > 0) {
        collectOptimizedChildren(node.children, target);
      }
      continue;
    }

    const optimizedChildren: Array<SvgNode | string> = [];
    if (node.children !== undefined && node.children.length > 0) {
      collectOptimizedChildren(node.children, optimizedChildren);
    }

    if (kind === GroupAttrKind.TransformOnly && optimizedChildren.length === 1) {
      const only = optimizedChildren[0];
      if (typeof only !== 'string' && only.tag === 'g' && classifyGroup(only) === GroupAttrKind.TransformOnly) {
        target.push({
          tag: 'g',
          attrs: { transform: `${node.attrs.transform} ${only.attrs.transform}` },
          children: only.children,
        });
        continue;
      }
    }

    target.push({ ...node, children: optimizedChildren });
  }
};

/** 静态模式下的分组不动点优化：线性单遍自底向上拍平既无属性又无内联样式的空 `<g>`，并将单子连续纯 `transform` `<g>` 合并为单一 `<g>` */
export const optimizeStaticGroups = (nodes: ReadonlyArray<SvgNode>): Array<SvgNode> => {
  const result: Array<SvgNode> = [];
  collectOptimizedChildren(nodes, result);
  return result;
};
