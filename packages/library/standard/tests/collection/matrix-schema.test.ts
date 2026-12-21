import { describe, expect, it } from 'vitest';

import { MatrixSchema } from '../../src/collection/matrix/schema';

const base = { namespace: 'standard', type: 'matrix' };

describe('MatrixSchema 契约', () => {
  it('保留三种矩形入口与空轴，拒绝锯齿行、互斥入口、溢出规模与重复/冲突身份', () => {
    for (const input of [
      { items: [['x', {}]] },
      { data: [[1, { nested: [2] }]] },
      { skeleton: { rows: 0, columns: 3 } },
      { skeleton: { labels: [['a', '']] } },
      { items: [[], []] },
    ]) {
      const source = JSON.parse(JSON.stringify({ ...base, ...input }));
      expect(MatrixSchema.parse(source)).toMatchObject(input);
    }

    for (const fields of [
      {},
      { items: [], data: [] },
      { data: [[1], [2, 3]] },
      { skeleton: { labels: [['x'], []] } },
      { skeleton: { rows: Number.MAX_SAFE_INTEGER, columns: 2 } },
      { skeleton: { rows: 1, columns: 1, labels: [['x']] } },
      { items: [], dataExpand: true },
      { skeleton: { rows: 0, columns: 0 }, dataExpand: false },
      { data: [[null]], cellIdMode: 'index' },
      { items: [['x']], cellIdMode: 'string' },
      { items: [['x']], index: { row: { labels: [] } } },
      { items: [['x']], index: { column: { start: 0, labels: ['x'] } } },
      { items: [[{ id: 'a' }, { id: 'a' }]] },
      { id: 'm', cellIdMode: 'index', items: [[{ id: 'm-0-1' }, {}]] },
    ]) {
      expect(MatrixSchema.safeParse({ ...base, ...fields }).success).toBe(false);
    }
  });

  it('双轴索引独立配置且不向 labels 注入 start，锯齿行错误定位到实际行下标', () => {
    expect(MatrixSchema.parse({ ...base, items: [['x']], index: { row: { labels: ['r'] } } }).index).toEqual({
      row: { labels: ['r'], position: 'before' },
    });
    expect(MatrixSchema.parse({ ...base, items: [], index: {} }).index).toEqual({});

    const result = MatrixSchema.safeParse({ ...base, data: [[1], []] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some(issue => issue.path.join('.') === 'data.1')).toBe(true);
  });
});
