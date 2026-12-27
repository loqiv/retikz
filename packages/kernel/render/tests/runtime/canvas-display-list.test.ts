import { createSceneIdentity } from '@retikz/reconciler';
import { expect, it } from 'vitest';

import { buildDisplayList, prepareDisplayListUpdate } from '../../src/canvas/runtime/state/display-list';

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

it('F-01：省略 strokeWidth 但存在可见描边时按默认线宽 1 扩展脏区，strokeWidth<=0 或无描边不扩展', () => {
  const root = createSceneIdentity(['root']);
  const ids = ['rect-default', 'path-default', 'rect-zero', 'rect-fill-only'].map(name => createSceneIdentity([name]));
  const items = buildDisplayList({
    root,
    revision: 1,
    topology: ids.map((identity, index) => ({
      identity,
      semanticOwner: identity,
      parent: root,
      primitivePath: ['primitives', index],
    })),
    scene: {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 100, height: 100 },
      primitives: [
        { type: 'rect', x: 10, y: 10, width: 20, height: 20, stroke: '#111' },
        {
          type: 'path',
          commands: [
            { kind: 'move', to: [10, 10] },
            { kind: 'line', to: [30, 30] },
          ],
          stroke: '#111',
        },
        { type: 'rect', x: 10, y: 10, width: 20, height: 20, stroke: '#111', strokeWidth: 0 },
        { type: 'rect', x: 10, y: 10, width: 20, height: 20, fill: '#f00' },
      ],
    },
  });

  expect(items?.[0].bounds).toEqual({ x: 9, y: 9, width: 22, height: 22 });
  expect(items?.[1].bounds).toEqual({ x: 5, y: 5, width: 30, height: 30 });
  expect(items?.[2].bounds).toEqual({ x: 10, y: 10, width: 20, height: 20 });
  expect(items?.[3].bounds).toEqual({ x: 10, y: 10, width: 20, height: 20 });
});

it('含 fill 或 stroke resourceRef 的图元与增量补丁拒绝进入局部重绘，回退全量资源校验', () => {
  const root = createSceneIdentity(['root']);
  const rectId = createSceneIdentity(['box']);
  const baseRect = { type: 'rect' as const, id: 'box', x: 0, y: 0, width: 20, height: 20, fill: '#ef4444' };
  const refRect = {
    type: 'rect' as const,
    id: 'box',
    x: 0,
    y: 0,
    width: 20,
    height: 20,
    fill: { kind: 'resourceRef' as const, id: 'missing-paint' },
  };
  const items = buildDisplayList({
    root,
    revision: 0,
    topology: [{ identity: rectId, semanticOwner: rectId, parent: root, primitivePath: ['primitives', 0] }],
    scene: {
      resources: { paints: [], clips: [] },
      animations: [],
      layout: { x: 0, y: 0, width: 40, height: 40 },
      primitives: [baseRect],
    },
  });
  expect(items).toHaveLength(1);

  const update = prepareDisplayListUpdate(
    items,
    {
      kind: 'patch',
      baseRevision: 0,
      revision: 1,
      patches: [{ kind: 'update', identity: rectId, semanticOwner: rectId, primitive: refRect }],
    },
    () => ({ binding: { identity: rectId, semanticOwner: rectId }, primitive: refRect, children: [] }),
  );
  expect(update).toBeUndefined();
});
