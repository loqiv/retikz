import type { IRChild, IRScene } from '@retikz/core';
import {
  CompositeBaseSchema,
  defineComposite,
  naturalLayoutProposal,
  resolveCoreProviderDependencies,
} from '@retikz/core';
import { ReconcilerMode, SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import {
  arrayProviderContribution,
  chainProviderContribution,
  createArray,
  createChain,
  createMap,
  createMatrix,
  createQueue,
  createStack,
  createTree,
  mapProviderContribution,
  matrixProviderContribution,
  queueProviderContribution,
  stackProviderContribution,
  treeProviderContribution,
} from '../../src/collection';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { textsOf } from '../helpers/scene-primitives';

const collectionOptions = resolveCoreProviderDependencies({
  contributions: [
    arrayProviderContribution,
    chainProviderContribution,
    mapProviderContribution,
    matrixProviderContribution,
    queueProviderContribution,
    stackProviderContribution,
    treeProviderContribution,
  ],
});

const collectionCases: Array<{ name: string; before: IRChild; after: IRChild }> = [
  {
    name: 'array',
    before: createArray({ items: ['A', 'B'] }),
    after: createArray({ items: ['A', 'LongerValue', 'C'] }),
  },
  {
    name: 'map',
    before: createMap({ entries: [{ key: 'k1', value: 'v1' }] }),
    after: createMap({
      entries: [
        { key: 'k1', value: 'updated-v1' },
        { key: 'k2', value: 'v2' },
      ],
    }),
  },
  {
    name: 'matrix',
    before: createMatrix({
      items: [
        ['1', '2'],
        ['3', '4'],
      ],
    }),
    after: createMatrix({
      items: [
        ['1', '200'],
        ['3', '4'],
      ],
    }),
  },
  {
    name: 'chain',
    before: createChain({
      items: ['Start', { kind: 'parallel', branches: [{ items: ['B1'] }, { items: ['B2'] }] }, 'End'],
    }),
    after: createChain({
      items: ['Start', { kind: 'parallel', branches: [{ items: ['B1', 'B1b'] }, { items: ['B2'] }] }, 'End'],
    }),
  },
  {
    name: 'queue',
    before: createQueue({ items: ['front', 'back'], arrow: true }),
    after: createQueue({ items: ['front', 'middle', 'back'], arrow: true }),
  },
  {
    name: 'stack',
    before: createStack({ items: ['bottom', 'top'], arrow: true }),
    after: createStack({ items: ['bottom', 'mid', 'top'], arrow: true }),
  },
  {
    name: 'tree',
    before: createTree({ root: { content: 'R', children: ['L', 'R1'] } }),
    after: createTree({ root: { content: 'R', children: [{ content: 'L', children: ['LL'] }, 'R1'] } }),
  },
];

describe('全集合增量更新等价性与父容器 contribution 测量契约', () => {
  it.each([
    ...collectionCases,
    {
      name: 'array items → data',
      before: createArray({ items: [{ id: 'removed', content: 'obsolete' }, 'B'] }),
      after: createArray({ data: ['replacement'] }),
      removedText: 'obsolete',
    },
  ])('$name 在增量更新后与独立全量编译结果完全等价', example => {
    const { before, after } = example;
    const sceneOf = (child: IRChild): IRScene => ({
      type: 'scene',
      version: 1,
      children: [{ type: 'scope', children: [child] }],
    });
    const session = new SceneReconciler(collectionOptions, { mode: ReconcilerMode.Incremental });
    try {
      const initial = session.mount(sceneOf(before)).compilation.result.scene;
      expect(initial).toEqual(compileTestResult(sceneOf(before), collectionOptions).scene);

      session.update({
        patched: [
          { kind: 'update', target: { kind: 'child', scopeId: session.getScopeId([0]), index: 0 }, input: after },
        ],
      });
      const updated = session.read().compilation.result.scene;
      if ('removedText' in example) {
        const labels = (scene: typeof initial) =>
          textsOf(scene.primitives).flatMap(text => text.lines.map(line => line.text));
        expect(labels(initial)).toContain(example.removedText);
        expect(labels(updated)).not.toContain(example.removedText);
      }
      expect(updated).not.toEqual(initial);
      expect(updated).toEqual(compileTestResult(sceneOf(after), collectionOptions).scene);
    } finally {
      session.dispose();
    }
  });

  it.each(collectionCases)('$name 作为子项被父容器请求 x/y/both contribution 时与最终分配尺寸一致', ({ before }) => {
    const expected = compileMeasured(before, { ...collectionOptions, padding: 0 }).allocationBounds;
    const measured: Record<string, unknown> = {};
    const probeParent = defineComposite({
      namespace: 'collection-contrib',
      type: 'probe',
      schema: CompositeBaseSchema.extend({ namespace: literal('collection-contrib'), type: literal('probe') }),
      prepare: (_, ctx) => ctx.getOrCreateChild('subject', () => before),
      layout: (child, _, ctx) => {
        for (const axis of ['x', 'y', 'both'] as const) {
          const probe = ctx.tryMeasureChild(child, naturalLayoutProposal, axis);
          if (probe.kind === 'failed') return ctx.raise(probe.failure);
          measured[axis] = probe.result;
        }
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: () => ({ children: [] }),
    });

    compileTestResult(
      { type: 'scene', version: 1, children: [{ namespace: 'collection-contrib', type: 'probe' }] },
      { ...collectionOptions, composites: [probeParent, ...(collectionOptions.composites ?? [])], padding: 0 },
    );

    expect(measured.x).toEqual({ axis: 'x', width: expected.width });
    expect(measured.y).toEqual({ axis: 'y', height: expected.height });
    expect(measured.both).toEqual({ axis: 'both', width: expected.width, height: expected.height });
  });
});
