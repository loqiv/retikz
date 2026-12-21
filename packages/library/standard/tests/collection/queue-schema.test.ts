import { describe, expect, it } from 'vitest';

import { QueueSchema } from '../../src/collection/queue/schema';

const base = { namespace: 'standard', type: 'queue' };

describe('QueueSchema 契约', () => {
  it('校验三入口互斥、dataExpand 限制、重复单元 id 路径与箭头对象补齐 false', () => {
    for (const content of [{ items: ['front', 'back'] }, { data: [1, { a: 2 }] }, { skeleton: { count: 0 } }]) {
      const parsed = QueueSchema.parse({ ...base, ...content });
      expect(parsed.border).toBe(true);
      expect(parsed.arrow).toBe(false);
      expect(QueueSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }

    for (const fields of [
      { items: [], data: [] },
      { items: [], dataExpand: true },
      { items: [], border: { children: [] } },
      { items: [], arrow: { input: { children: [] } } },
      { skeleton: { count: 1, labels: ['a'] } },
    ]) {
      expect(QueueSchema.safeParse({ ...base, ...fields }).success).toBe(false);
    }

    const dup = QueueSchema.safeParse({ ...base, items: [{ id: 'x' }, { id: 'x' }] });
    expect(dup.success).toBe(false);
    if (!dup.success) {
      expect(dup.error.issues).toContainEqual(expect.objectContaining({ path: ['items', 1, 'id'] }));
    }

    expect(QueueSchema.parse({ ...base, items: [], arrow: { input: true } }).arrow).toEqual({
      input: true,
      output: false,
    });
    expect(QueueSchema.parse({ ...base, items: [], arrow: {} }).arrow).toEqual({ input: false, output: false });
  });
});
