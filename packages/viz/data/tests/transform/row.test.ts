import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, number, object } from 'zod';

import type { DataRecord } from '../../src';
import {
  applyDataTransforms,
  defineDataSelector,
  defineDataSelectorImplementation,
  readSourceIndex,
  resolveDataSelectorImplementationRegistry,
  resolveDataSelectorRegistry,
  tagSourceIndex,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';

const ORDERS: Array<DataRecord> = [
  { region: 'N', product: 'A', revenue: 3 },
  { region: 'N', product: 'B', revenue: 5 },
  { region: 'S', product: 'A', revenue: 2 },
  { region: 'S', product: 'A', revenue: 4 },
];

describe('sort 变换', () => {
  it.each(['ascending', 'descending'] as const)('混合键 %s 排序与首尾及中位选择对所有排列一致', order => {
    const keys = [2, 10, '15'];
    const expected = order === 'ascending' ? keys : [...keys].reverse();
    for (const first of keys) {
      for (const last of keys) {
        if (first === last) continue;
        const rows = [first, keys.find(key => key !== first && key !== last), last].map(value => ({ value }));
        const sorted = applyDataTransforms(rows, [{ kind: 'sort', params: { field: 'value', order } }]);
        expect(sorted.rows.map(row => row.value)).toEqual(expected);
        const orderBy = [{ field: 'value', order }];
        const selectors = [
          { kind: 'first', orderBy },
          { kind: 'nth', index: 1, orderBy },
          { kind: 'last', orderBy },
        ] as const;
        const selected = selectors.map(
          selector => applyDataTransforms(rows, [{ kind: 'select', params: { selector } }]).rows[0].value,
        );
        expect(selected).toEqual(expected);
      }
    }
  });

  it('支持升序、降序与稳定排序，并在两个方向上均将缺失与非有限值排在最后', () => {
    expect(
      applyDataTransforms([{ m: 3 }, { m: 1 }, { m: 2 }], [{ kind: 'sort', params: { field: 'm' } }]).rows.map(
        row => row.m,
      ),
    ).toEqual([1, 2, 3]);
    expect(
      applyDataTransforms(
        [{ m: 1 }, { m: 3 }, { m: 2 }],
        [{ kind: 'sort', params: { field: 'm', order: 'descending' } }],
      ).rows.map(row => row.m),
    ).toEqual([3, 2, 1]);

    const stableRows = [
      { m: 1, tag: 'a' },
      { m: 1, tag: 'b' },
      { m: 0, tag: 'c' },
    ];
    expect(
      applyDataTransforms(stableRows, [{ kind: 'sort', params: { field: 'm' } }]).rows.map(row => row.tag),
    ).toEqual(['c', 'a', 'b']);

    const rowsWithMissing: Array<DataRecord> = [
      { id: 'missing-undefined' },
      { id: 'two', value: 2 },
      { id: 'invalid-nan', value: Number.NaN },
      { id: 'one', value: 1 },
      { id: 'missing-null', value: null },
    ];
    expect(
      applyDataTransforms(rowsWithMissing, [{ kind: 'sort', params: { field: 'value' } }]).rows.map(row => row.id),
    ).toEqual(['one', 'two', 'missing-undefined', 'invalid-nan', 'missing-null']);
    expect(
      applyDataTransforms(rowsWithMissing, [
        { kind: 'sort', params: { field: 'value', order: 'descending' } },
      ]).rows.map(row => row.id),
    ).toEqual(['two', 'one', 'missing-undefined', 'invalid-nan', 'missing-null']);
  });

  it.each(['ascending', 'descending'] as const)('按字段顺序在分层分组内稳定排序：%s', order => {
    const rows = tagSourceIndex([
      { team: 'Z', item: 'x', value: 2, record: 'r1' },
      { team: 'A', item: 'x', value: 9, record: 'r2' },
      { team: 'Z', item: 'y', value: 1, record: 'r3' },
      { team: 'Z', item: 'x', value: 1, record: 'r4' },
      { team: 'Z', item: 'x', value: 2, record: 'r5' },
      { team: 'A', item: 'x', value: 3, record: 'r6' },
    ]);
    const original = [...rows];
    const output = applyDataTransforms(rows, [
      { kind: 'sort', params: { field: 'value', groupBy: ['team', 'item'], order } },
    ]).rows;
    const indices = order === 'ascending' ? [3, 0, 4, 2, 5, 1] : [0, 4, 3, 2, 1, 5];

    expect(output).toEqual(indices.map(index => rows[index]));
    expect(output.map(readSourceIndex)).toEqual(indices);
    expect(rows).toEqual(original);
  });

  it('空 groupBy 等价于全局排序', () => {
    const rows = [{ value: 3 }, { value: 1 }, { value: 2 }];
    expect(applyDataTransforms(rows, [{ kind: 'sort', params: { field: 'value', groupBy: [] } }]).rows).toEqual(
      applyDataTransforms(rows, [{ kind: 'sort', params: { field: 'value' } }]).rows,
    );
  });
});

describe('select 变换', () => {
  it('按组选择并保留行级来源索引、输出 rankAs 与分层父组顺序', () => {
    const maxByRegion = applyDataTransforms(tagSourceIndex(ORDERS), [
      { kind: 'select', params: { groupBy: ['region'], selector: { kind: 'max', by: 'revenue', tie: 'first' } } },
    ]).rows;
    expect(maxByRegion).toEqual([
      expect.objectContaining({ region: 'N', product: 'B', revenue: 5 }),
      expect.objectContaining({ region: 'S', product: 'A', revenue: 4 }),
    ]);
    expect(maxByRegion.map(readSourceIndex)).toEqual([1, 3]);

    const topRanked = applyDataTransforms(ORDERS, [
      {
        kind: 'select',
        params: { groupBy: ['region'], selector: { kind: 'top', by: 'revenue', n: 2 }, rankAs: 'rank' },
      },
    ]).rows;
    expect(topRanked.map(row => [row.region, row.revenue, row.rank])).toEqual([
      ['N', 5, 1],
      ['N', 3, 2],
      ['S', 4, 1],
      ['S', 2, 2],
    ]);

    const hierarchical = tagSourceIndex([
      { team: 'A', item: 'phone', value: 10 },
      { team: 'B', item: 'phone', value: 60 },
      { team: 'A', item: 'book', value: 30 },
      { team: 'B', item: 'book', value: 5 },
      { team: 'A', item: 'phone', value: 40 },
      { team: 'B', item: 'phone', value: 20 },
      { team: 'A', item: 'book', value: 30 },
      { team: 'B', item: 'book', value: 35 },
    ]);
    const selected = applyDataTransforms(hierarchical, [
      { kind: 'select', params: { groupBy: ['team', 'item'], selector: { kind: 'max', by: 'value', tie: 'all' } } },
    ]).rows;
    expect(selected.map(readSourceIndex)).toEqual([4, 2, 6, 1, 7]);
  });

  it('在 top / bottom 选择器中精确处理 first / last / all 边界并列与多重并列', () => {
    const topRows: Array<DataRecord> = [
      { id: 'A', score: 10 },
      { id: 'B', score: 9 },
      { id: 'C', score: 9 },
      { id: 'D', score: 8 },
    ];
    expect(
      applyDataTransforms(topRows, [
        { kind: 'select', params: { selector: { kind: 'top', by: 'score', n: 2 } } },
      ]).rows.map(row => row.id),
    ).toEqual(['A', 'B']);
    expect(
      applyDataTransforms(topRows, [
        { kind: 'select', params: { selector: { kind: 'top', by: 'score', n: 2, tie: 'last' } } },
      ]).rows.map(row => row.id),
    ).toEqual(['A', 'C']);
    expect(
      applyDataTransforms(topRows, [
        { kind: 'select', params: { selector: { kind: 'top', by: 'score', n: 2, tie: 'all' } } },
      ]).rows.map(row => row.id),
    ).toEqual(['A', 'B', 'C']);

    const bottomRows: Array<DataRecord> = [
      { id: 'A', score: 1 },
      { id: 'B', score: 2 },
      { id: 'C', score: 2 },
      { id: 'D', score: 3 },
    ];
    expect(
      applyDataTransforms(bottomRows, [
        { kind: 'select', params: { selector: { kind: 'bottom', by: 'score', n: 2, tie: 'last' } } },
      ]).rows.map(row => row.id),
    ).toEqual(['A', 'C']);

    const multiTieRows: Array<DataRecord> = [
      { id: 'A', score: 10 },
      { id: 'B', score: 10 },
      { id: 'C', score: 10 },
    ];
    expect(
      applyDataTransforms(multiTieRows, [
        { kind: 'select', params: { selector: { kind: 'top', by: 'score', n: 2, tie: 'last' } } },
      ]).rows.map(row => row.id),
    ).toEqual(['B', 'C']);

    const mixedTieRows: Array<DataRecord> = [
      { id: 'A', score: 20 },
      { id: 'B', score: 10 },
      { id: 'C', score: 10 },
      { id: 'D', score: 10 },
      { id: 'E', score: 5 },
    ];
    expect(
      applyDataTransforms(mixedTieRows, [
        { kind: 'select', params: { selector: { kind: 'top', by: 'score', n: 3, tie: 'last' } } },
      ]).rows.map(row => row.id),
    ).toEqual(['A', 'C', 'D']);
  });

  it('在升序和降序 orderBy 选择器中均将缺失值排在最后', () => {
    const rows: Array<DataRecord> = [
      { id: 'missing-undefined' },
      { id: 'two', value: 2 },
      { id: 'one', value: 1 },
      { id: 'invalid-nan', value: Number.NaN },
      { id: 'missing-null', value: null },
    ];

    expect(
      applyDataTransforms(rows, [
        { kind: 'select', params: { selector: { kind: 'first', orderBy: [{ field: 'value', order: 'descending' }] } } },
      ]).rows[0]?.id,
    ).toBe('two');
    expect(
      applyDataTransforms(rows, [
        {
          kind: 'select',
          params: { selector: { kind: 'nth', orderBy: [{ field: 'value', order: 'descending' }], index: 1 } },
        },
      ]).rows[0]?.id,
    ).toBe('one');
    expect(
      applyDataTransforms(rows, [
        { kind: 'select', params: { selector: { kind: 'last', orderBy: [{ field: 'value', order: 'descending' }] } } },
      ]).rows[0]?.id,
    ).toBe('missing-null');
    expect(
      applyDataTransforms(rows, [
        { kind: 'select', params: { selector: { kind: 'first', orderBy: [{ field: 'value', order: 'ascending' }] } } },
      ]).rows[0]?.id,
    ).toBe('one');
    expect(
      applyDataTransforms(rows, [
        { kind: 'select', params: { selector: { kind: 'last', orderBy: [{ field: 'value', order: 'ascending' }] } } },
      ]).rows[0]?.id,
    ).toBe('missing-null');
  });

  it('支持通过注册表接入自定义行选择器', () => {
    const nearest = defineDataSelector({
      kind: 'nearest',
      schema: object({ kind: literal('nearest'), field: NonBlankStringSchema, target: number() }),
      inputFields: operation => [operation.field],
    });
    const nearestImplementation = defineDataSelectorImplementation({
      definition: nearest,
      select: (rows, operation) => {
        const ranked = [...rows].sort(
          (left, right) =>
            Math.abs(Number(left[operation.field]) - operation.target) -
            Math.abs(Number(right[operation.field]) - operation.target),
        );
        return ranked.length === 0 ? [] : [{ row: ranked[0], rank: 1 }];
      },
    });
    const selectors = resolveDataSelectorRegistry([nearest]);

    const out = applyDataTransforms(
      [
        { group: 'A', value: 2 },
        { group: 'A', value: 9 },
        { group: 'A', value: 14 },
      ],
      [
        {
          kind: 'select',
          params: { groupBy: ['group'], selector: { kind: 'nearest', field: 'value', target: 10 }, rankAs: 'rank' },
        },
      ],
      {
        context: {
          ...DEFAULT_DATA_TRANSFORM_CONTEXT,
          registries: {
            selectors,
            selectorImplementations: resolveDataSelectorImplementationRegistry(selectors, [nearestImplementation]),
          },
        },
      },
    ).rows;

    expect(out).toEqual([expect.objectContaining({ group: 'A', value: 9, rank: 1 })]);
  });
});
