import type { ClipResource } from '@retikz/core';

import { buildPathD } from '../path-d-builder';
import type { SvgNode } from '../types';

/** 把 clip Scene resource 构建为带指定 id 的 SVG clipPath 描述节点 */
export const buildClipDefinition = (resource: ClipResource, id: string): SvgNode => ({
  tag: 'clipPath',
  attrs: { id },
  children: [
    {
      tag: 'path',
      attrs: { d: buildPathD(resource.path.commands), 'clip-rule': resource.path.fillRule },
    },
  ],
});
