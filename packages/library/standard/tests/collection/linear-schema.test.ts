import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import { QueueSchema, StackSchema } from '../../src/collection';

describe.each([
  ['queue', QueueSchema],
  ['stack', StackSchema],
] as const)('%s 线性集合契约', (type, schema: ZodType<{ arrow?: unknown }>) => {
  const base = { namespace: 'standard', type };
  it('拒绝混用来源、非法箭头与重复标识，保留缺省侧关闭语义', () => {
    for (const fields of [
      { items: [], data: [] },
      { items: [], dataExpand: true },
      { items: [], border: { children: [] } },
      { items: [], arrow: { input: { children: [] } } },
      { skeleton: { count: 1, labels: ['a'] } },
    ]) {
      expect(schema.safeParse({ ...base, ...fields }).success).toBe(false);
    }

    const dup = schema.safeParse({ ...base, items: [{ id: 'x' }, { id: 'x' }] });
    expect(dup.success).toBe(false);
    if (!dup.success) {
      expect(dup.error.issues).toContainEqual(expect.objectContaining({ path: ['items', 1, 'id'] }));
    }

    expect(schema.parse({ ...base, items: [], arrow: { input: true } }).arrow).toEqual({
      input: true,
      output: false,
    });
    expect(schema.parse({ ...base, items: [], arrow: {} }).arrow).toEqual({ input: false, output: false });
  });
});
