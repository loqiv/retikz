import { describe, expect, it } from 'vitest';

import { TreeSchema } from '../../src/collection/tree/schema';

const base = { namespace: 'standard', type: 'tree' };

describe('TreeSchema 契约', () => {
  it('保留字符串、对象、空树与空子槽递归结构，拒绝根节点 connection、重复节点 id 与非三段路由 fraction', () => {
    for (const input of [
      { root: null },
      { root: 'A' },
      { root: { content: 'A', children: ['', null, { content: 'B', node: { shape: 'diamond' } }] } },
    ]) {
      const parsed = TreeSchema.parse({ ...base, ...input });
      expect(TreeSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }

    for (const input of [
      { root: { connection: {} } },
      { root: { children: [{ id: 'a' }, { id: 'a' }] } },
      { root: 'a', defaultConnection: { route: 'straight', fraction: 0.2 } },
    ]) {
      expect(TreeSchema.safeParse({ ...base, ...input }).success).toBe(false);
    }
  });
});
