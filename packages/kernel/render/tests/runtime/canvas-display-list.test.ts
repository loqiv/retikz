import { createSceneIdentity } from '@retikz/reconciler';
import { expect, it } from 'vitest';

import { buildDisplayList } from '../../src/runtime/canvas/display-list';

it('Canvas 局部重绘范围覆盖首行基线下方的全部文本及字号余量', () => {
  const root = createSceneIdentity(['root']);
  const identity = createSceneIdentity(['label']);
  const items = buildDisplayList({
    root,
    revision: 1,
    topology: [{ identity, semanticOwner: identity, parent: root, primitivePath: ['primitives', 0] }],
    scene: {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        {
          type: 'text',
          x: 40,
          y: 30,
          align: 'middle',
          baseline: 'alphabetic',
          lines: ['A', 'B', 'C', 'D'].map(text => ({ text })),
          fontSize: 10,
          lineHeight: 14,
          measuredWidth: 12,
          measuredHeight: 52,
        },
      ],
    },
  });

  expect(items?.[0].bounds).toEqual({ x: 24, y: 10, width: 32, height: 72 });
});
