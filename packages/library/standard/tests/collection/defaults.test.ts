import { resolveCoreProviderDependencies } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  arrayProviderContribution,
  ArraySchema,
  chainProviderContribution,
  ChainSchema,
  createArray,
  createChain,
  createMap,
  createMatrix,
  createQueue,
  createStack,
  createTree,
  mapProviderContribution,
  MapSchema,
  matrixProviderContribution,
  MatrixSchema,
  queueProviderContribution,
  QueueSchema,
  stackProviderContribution,
  StackSchema,
  treeProviderContribution,
  TreeSchema,
} from '../../src/collection';

const cases: Array<{ schema: ZodType; source: Record<string, unknown> }> = [
  { schema: ArraySchema, source: { type: 'array', items: ['A'] } },
  { schema: MapSchema, source: { type: 'map', entries: [{ key: 'A', value: 'B' }] } },
  { schema: MatrixSchema, source: { type: 'matrix', items: [['A']] } },
  { schema: ChainSchema, source: { type: 'chain', items: ['A'] } },
  { schema: StackSchema, source: { type: 'stack', items: ['A'] } },
  { schema: QueueSchema, source: { type: 'queue', items: ['A'] } },
];

describe('集合默认配置入口、工厂与 ProviderContribution 契约', () => {
  it.each(cases)('$source.type 的共享单元外观仅通过 defaultCell 配置，禁止内容或身份字段', ({ schema, source }) => {
    const input = {
      namespace: 'standard',
      ...source,
      defaultCell: {
        style: { fill: 'red', opacity: { fill: 0 } },
        layout: { width: 0, height: 24, padding: 0, overflow: 'clip' },
      },
    };
    expect(schema.parse(JSON.parse(JSON.stringify(input)))).toMatchObject(input);
    for (const field of ['content', 'id']) {
      expect(schema.safeParse({ ...input, defaultCell: { [field]: 'unexpected' } }).success).toBe(false);
    }
  });

  it('Tree 区分整棵树的 defaultNode/defaultConnection 与节点及入边实例覆盖', () => {
    const input = {
      namespace: 'standard',
      type: 'tree',
      defaultNode: { style: { fill: 'red' } },
      defaultConnection: false,
      root: { node: { style: { fill: 'blue' } }, children: [{ content: 'A', connection: { route: 'straight' } }] },
    };
    expect(TreeSchema.parse(JSON.parse(JSON.stringify(input)))).toMatchObject(input);
    for (const field of ['style', 'node', 'connection']) {
      expect(TreeSchema.safeParse({ ...input, [field]: {} }).success).toBe(false);
    }
  });

  it('全部 7 个集合工厂自动补齐 namespace/type 且对应 ProviderContribution 独立可解析', () => {
    expect(createArray({ items: ['a'] })).toMatchObject({ namespace: 'standard', type: 'array', items: ['a'] });
    expect(createChain({ items: ['a'] })).toMatchObject({ namespace: 'standard', type: 'chain', items: ['a'] });
    expect(createMap({ entries: [{ key: 'k', value: 'v' }] })).toMatchObject({ namespace: 'standard', type: 'map' });
    expect(createMatrix({ items: [['a']] })).toMatchObject({ namespace: 'standard', type: 'matrix' });
    expect(createQueue({ items: ['a'] })).toMatchObject({ namespace: 'standard', type: 'queue' });
    expect(createStack({ items: ['a'] })).toMatchObject({ namespace: 'standard', type: 'stack' });
    expect(createTree({ root: { content: 'root' } })).toMatchObject({ namespace: 'standard', type: 'tree' });

    const contributions = [
      arrayProviderContribution,
      chainProviderContribution,
      mapProviderContribution,
      matrixProviderContribution,
      queueProviderContribution,
      stackProviderContribution,
      treeProviderContribution,
    ];
    const resolved = resolveCoreProviderDependencies({ contributions });
    expect(resolved.composites?.map(item => `${item.namespace}.${item.type}`)).toEqual(
      expect.arrayContaining([
        'standard.array',
        'standard.chain',
        'standard.map',
        'standard.matrix',
        'standard.queue',
        'standard.stack',
        'standard.tree',
      ]),
    );
    expect(resolved.clips?.map(item => item.kind)).toContain('path');
  });
});
