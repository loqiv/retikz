import { describe, expect, it } from 'vitest';

import { StackSchema } from '../../src/collection/stack/schema';

const base = { namespace: 'standard', type: 'stack' };

describe('StackSchema 契约', () => {
  it('校验三入口互斥、dataExpand 限制、重复单元 id 路径与箭头对象补齐 false', () => {
    for (const content of [{ items: ['bottom', 'top'] }, { data: [1, { a: 2 }] }, { skeleton: { count: 0 } }]) {
      const parsed = StackSchema.parse({ ...base, ...content });
      expect(parsed.border).toBe(true);
      expect(parsed.arrow).toBe(false);
      expect(StackSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }

    for (const fields of [
      { items: [], data: [] },
      { items: [], dataExpand: true },
      { items: [], border: { children: [] } },
      { items: [], arrow: { input: { children: [] } } },
      { skeleton: { count: 1, labels: ['a'] } },
    ]) {
      expect(StackSchema.safeParse({ ...base, ...fields }).success).toBe(false);
    }

    const dup = StackSchema.safeParse({ ...base, items: [{ id: 'x' }, { id: 'x' }] });
    expect(dup.success).toBe(false);
    if (!dup.success) {
      expect(dup.error.issues).toContainEqual(expect.objectContaining({ path: ['items', 1, 'id'] }));
    }

    expect(StackSchema.parse({ ...base, items: [], arrow: { input: true } }).arrow).toEqual({
      input: true,
      output: false,
    });
    expect(StackSchema.parse({ ...base, items: [], arrow: {} }).arrow).toEqual({ input: false, output: false });
  });
});
