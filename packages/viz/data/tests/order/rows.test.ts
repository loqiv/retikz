import { describe, expect, it } from 'vitest';

import { compareRowsByFieldPath, DataSortOrder } from '../../src';

describe('行级路径比较', () => {
  it('按点分路径在升序与降序下比较有限数字与字符串', () => {
    const low = { nested: { score: 2, label: 'a' } };
    const high = { nested: { score: 10, label: 'b' } };

    expect(compareRowsByFieldPath(low, high, 'nested.score')).toBeLessThan(0);
    expect(compareRowsByFieldPath(low, high, 'nested.score', DataSortOrder.Descending)).toBeGreaterThan(0);
    expect(compareRowsByFieldPath(low, low, 'nested.score')).toBe(0);
    expect(compareRowsByFieldPath(low, high, 'nested.label')).toBeLessThan(0);
    expect(compareRowsByFieldPath(low, high, 'nested.label', DataSortOrder.Descending)).toBeGreaterThan(0);
  });

  it('在升序与降序下始终将缺失值与非有限数字排在有效值之后', () => {
    const valid = { value: 5 };
    const missing = {};
    const nanRow = { value: Number.NaN };
    const infRow = { value: Number.POSITIVE_INFINITY };

    for (const order of [DataSortOrder.Ascending, DataSortOrder.Descending]) {
      for (const bad of [missing, nanRow, infRow]) {
        expect(compareRowsByFieldPath(valid, bad, 'value', order)).toBeLessThan(0);
        expect(compareRowsByFieldPath(bad, valid, 'value', order)).toBeGreaterThan(0);
      }
      expect(compareRowsByFieldPath(missing, nanRow, 'value', order)).toBe(0);
    }
  });
});
