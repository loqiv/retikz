import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject } from 'zod';

import type { DataRecord } from '../../src';
import {
  applyDataTransforms,
  defineDataReducer,
  defineDataReducerImplementation,
  readSourceIndices,
  resolveDataReducerImplementationRegistry,
  resolveDataReducerRegistry,
  tagSourceIndex,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';

const ORDERS: Array<DataRecord> = [
  { region: 'N', product: 'A', revenue: 3 },
  { region: 'N', product: 'B', revenue: 5 },
  { region: 'S', product: 'A', revenue: 2 },
  { region: 'S', product: 'A', revenue: 4 },
];

describe('summarize 变换', () => {
  it('按单键、多键与全局分组计算多种内置指标并保留组级来源索引', () => {
    const multi = applyDataTransforms(ORDERS, [
      {
        kind: 'summarize',
        params: {
          groupBy: ['region'],
          metrics: [
            { kind: 'sum', field: 'revenue', as: 'total' },
            { kind: 'mean', field: 'revenue', as: 'avg' },
            { kind: 'median', field: 'revenue', as: 'med' },
            { kind: 'min', field: 'revenue', as: 'low' },
            { kind: 'max', field: 'revenue', as: 'high' },
            { kind: 'count', as: 'orders' },
          ],
        },
      },
    ]).rows;

    expect(multi).toEqual([
      { region: 'N', total: 8, avg: 4, med: 4, low: 3, high: 5, orders: 2 },
      { region: 'S', total: 6, avg: 3, med: 3, low: 2, high: 4, orders: 2 },
    ]);

    const compound = applyDataTransforms(ORDERS, [
      {
        kind: 'summarize',
        params: { groupBy: ['region', 'product'], metrics: [{ kind: 'sum', field: 'revenue', as: 't' }] },
      },
    ]).rows;
    expect(compound).toEqual([
      { region: 'N', product: 'A', t: 3 },
      { region: 'N', product: 'B', t: 5 },
      { region: 'S', product: 'A', t: 6 },
    ]);

    const global = applyDataTransforms(tagSourceIndex(ORDERS), [
      {
        kind: 'summarize',
        params: {
          metrics: [
            { kind: 'count', as: 'orders' },
            { kind: 'sum', field: 'revenue', as: 'totalRevenue' },
          ],
        },
      },
    ]).rows;
    expect(global).toEqual([expect.objectContaining({ orders: 4, totalRevenue: 14 })]);
    expect(readSourceIndices(global[0])).toEqual([0, 1, 2, 3]);
  });

  it('在分层分组下保持父级完整输出顺序并保留每组来源索引', () => {
    const rows = tagSourceIndex([
      { team: 'A', item: 'phone', value: 10 },
      { team: 'B', item: 'phone', value: 60 },
      { team: 'A', item: 'book', value: 30 },
      { team: 'B', item: 'book', value: 5 },
      { team: 'A', item: 'phone', value: 40 },
      { team: 'B', item: 'phone', value: 20 },
      { team: 'A', item: 'book', value: 30 },
      { team: 'B', item: 'book', value: 35 },
    ]);
    const summarized = applyDataTransforms(rows, [
      { kind: 'summarize', params: { groupBy: ['team', 'item'], metrics: [{ kind: 'count', as: 'count' }] } },
    ]).rows;

    expect(summarized.map(row => [row.team, row.item, row.count])).toEqual([
      ['A', 'phone', 2],
      ['A', 'book', 2],
      ['B', 'phone', 2],
      ['B', 'book', 2],
    ]);
    expect(summarized.map(readSourceIndices)).toEqual([
      [0, 4],
      [2, 6],
      [1, 5],
      [3, 7],
    ]);
  });

  it('支持自定义归约器、跨组复用已解析参数，并在执行前拦截输出碰撞', () => {
    const weightedMean = defineDataReducer({
      kind: 'weighted-mean',
      schema: object({
        kind: literal('weighted-mean'),
        field: NonBlankStringSchema,
        weight: NonBlankStringSchema,
        as: NonBlankStringSchema,
      }),
      inputFields: operation => [operation.field, operation.weight],
      outputs: operation => [{ field: operation.as }],
    });
    const weightedMeanImpl = defineDataReducerImplementation({
      definition: weightedMean,
      reduce: (rows, operation) => {
        const weighted = rows.reduce(
          (sum, row) => sum + Number(row[operation.field]) * Number(row[operation.weight]),
          0,
        );
        const weights = rows.reduce((sum, row) => sum + Number(row[operation.weight]), 0);
        return { [operation.as]: weighted / weights };
      },
    });
    const weightedRegistry = resolveDataReducerRegistry([weightedMean]);

    expect(
      applyDataTransforms(
        [
          { group: 'A', value: 10, weight: 1 },
          { group: 'A', value: 20, weight: 3 },
        ],
        [
          {
            kind: 'summarize',
            params: {
              groupBy: ['group'],
              metrics: [{ kind: 'weighted-mean', field: 'value', weight: 'weight', as: 'weightedValue' }],
            },
          },
        ],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: {
              reducers: weightedRegistry,
              reducerImplementations: resolveDataReducerImplementationRegistry(weightedRegistry, [weightedMeanImpl]),
            },
          },
        },
      ).rows,
    ).toEqual([expect.objectContaining({ group: 'A', weightedValue: 17.5 })]);

    let parses = 0;
    const preparedCount = defineDataReducer({
      kind: 'prepared-count',
      schema: strictObject({
        kind: literal('prepared-count'),
        as: NonBlankStringSchema,
        factor: number()
          .default(2)
          .transform(value => {
            parses += 1;
            return value + 1;
          }),
      }),
      outputs: operation => [{ field: operation.as }],
    });
    const preparedImpl = defineDataReducerImplementation({
      definition: preparedCount,
      reduce: (rows, operation) => ({ [operation.as]: rows.length * operation.factor }),
    });
    const preparedRegistry = resolveDataReducerRegistry([preparedCount]);
    const runPrepared = (rows: Array<DataRecord>) =>
      applyDataTransforms(
        rows,
        [{ kind: 'summarize', params: { groupBy: ['region'], metrics: [{ kind: 'prepared-count', as: 'count' }] } }],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: {
              reducers: preparedRegistry,
              reducerImplementations: resolveDataReducerImplementationRegistry(preparedRegistry, [preparedImpl]),
            },
          },
        },
      ).rows;

    expect(runPrepared(ORDERS.slice(0, 2))).toEqual([{ region: 'N', count: 6 }]);
    const firstParses = parses;
    parses = 0;
    expect(runPrepared(ORDERS)).toEqual([
      { region: 'N', count: 6 },
      { region: 'S', count: 6 },
    ]);
    expect(parses).toBe(firstParses);
    expect(parses).toBeGreaterThan(0);

    let collisionCalls = 0;
    const groupWriter = defineDataReducer({
      kind: 'group-writer',
      schema: strictObject({ kind: literal('group-writer') }),
      outputs: () => [{ field: 'group' }],
    });
    const statA = defineDataReducer({
      kind: 'stat-a',
      schema: strictObject({ kind: literal('stat-a') }),
      outputs: () => [{ field: 'stat' }],
    });
    const statB = defineDataReducer({
      kind: 'stat-b',
      schema: strictObject({ kind: literal('stat-b') }),
      outputs: () => [{ field: 'stat' }],
    });
    const collisionRegistry = resolveDataReducerRegistry([groupWriter, statA, statB]);
    const collisionImpls = resolveDataReducerImplementationRegistry(collisionRegistry, [
      defineDataReducerImplementation({
        definition: groupWriter,
        reduce: () => {
          collisionCalls += 1;
          return { group: 2 };
        },
      }),
      defineDataReducerImplementation({
        definition: statA,
        reduce: () => {
          collisionCalls += 1;
          return { stat: 1 };
        },
      }),
      defineDataReducerImplementation({
        definition: statB,
        reduce: () => {
          collisionCalls += 1;
          return { stat: 2 };
        },
      }),
    ]);

    expect(() =>
      applyDataTransforms(
        [{ group: 'A', value: 1 }],
        [{ kind: 'summarize', params: { groupBy: ['group'], metrics: [{ kind: 'group-writer' }] } }],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: { reducers: collisionRegistry, reducerImplementations: collisionImpls },
          },
        },
      ),
    ).toThrow('data: reducer output field "group" must not collide with a groupBy field');

    expect(() =>
      applyDataTransforms(
        [{ value: 1 }],
        [{ kind: 'summarize', params: { metrics: [{ kind: 'stat-a' }, { kind: 'stat-b' }] } }],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: { reducers: collisionRegistry, reducerImplementations: collisionImpls },
          },
        },
      ),
    ).toThrow('data: duplicate reducer output field "stat"');
    expect(collisionCalls).toBe(0);
  });

  it('可与后续 stack 变换串联（先聚合再堆叠）', () => {
    const out = applyDataTransforms(ORDERS, [
      {
        kind: 'summarize',
        params: { groupBy: ['region', 'product'], metrics: [{ kind: 'sum', field: 'revenue', as: 'total' }] },
      },
      { kind: 'stack', params: { x: 'region', y: 'total', groupBy: 'product' } },
    ]).rows;

    expect(out.find(row => row.region === 'N' && row.product === 'A')).toMatchObject({ y0: 0, y1: 3 });
    expect(out.find(row => row.region === 'N' && row.product === 'B')).toMatchObject({ y0: 3, y1: 8 });
  });
});

describe('annotate 变换', () => {
  it('空选择清除同名旧值，其他组仍按选择结果写入，输入行保持不变', () => {
    const rows = [
      { group: 'A', value: undefined, rank: 99, peak: 100 },
      { group: 'B', value: 2, rank: 99, peak: 100 },
      { group: 'B', value: 3, rank: 99, peak: 100 },
    ];
    const result = applyDataTransforms(rows, [
      {
        kind: 'annotate',
        params: {
          groupBy: ['group'],
          selectors: [
            { selector: { kind: 'nth', orderBy: [{ field: 'value' }], index: 1 }, as: 'rank' },
            { selector: { kind: 'max', by: 'value' }, as: 'peak' },
          ],
        },
      },
    ]);
    expect(result.rows).toStrictEqual([
      { ...rows[0], rank: undefined, peak: undefined },
      { ...rows[1], rank: 2, peak: 3 },
      { ...rows[2], rank: 2, peak: 3 },
    ]);
    expect(rows[0]).toMatchObject({ rank: 99, peak: 100 });
  });

  it('按组回填统计指标、含 by 选择器的代表值以及无 by 选择器的排名', () => {
    const out = applyDataTransforms(ORDERS, [
      {
        kind: 'annotate',
        params: {
          groupBy: ['region'],
          metrics: [{ kind: 'mean', field: 'revenue', as: 'regionMean' }],
          selectors: [
            { selector: { kind: 'max', by: 'revenue' }, as: 'regionMax' },
            { selector: { kind: 'nth', orderBy: [{ field: 'revenue' }], index: 1 }, as: 'secondRank' },
          ],
        },
      },
    ]).rows;

    expect(out).toHaveLength(ORDERS.length);
    expect(out.map(row => [row.region, row.revenue, row.regionMean, row.regionMax, row.secondRank])).toEqual([
      ['N', 3, 4, 5, 2],
      ['N', 5, 4, 5, 2],
      ['S', 2, 3, 4, 2],
      ['S', 4, 3, 4, 2],
    ]);
  });

  it('支持自定义归约器与选择器共处，并在执行前拒绝两者字段名碰撞', () => {
    let collidedCalls = 0;
    const meanWriter = defineDataReducer({
      kind: 'mean-writer',
      schema: strictObject({ kind: literal('mean-writer') }),
      outputs: () => [{ field: 'mean' }],
    });
    const statWriter = defineDataReducer({
      kind: 'stat-writer',
      schema: strictObject({ kind: literal('stat-writer') }),
      outputs: () => [{ field: 'stat' }],
    });
    const registry = resolveDataReducerRegistry([meanWriter, statWriter]);
    const impls = resolveDataReducerImplementationRegistry(registry, [
      defineDataReducerImplementation({
        definition: meanWriter,
        reduce: rows => ({ mean: rows.reduce((sum, row) => sum + Number(row.value), 0) / rows.length }),
      }),
      defineDataReducerImplementation({
        definition: statWriter,
        reduce: () => {
          collidedCalls += 1;
          return { stat: 1 };
        },
      }),
    ]);

    expect(
      applyDataTransforms(
        [{ value: 1 }, { value: 2 }],
        [
          {
            kind: 'annotate',
            params: {
              metrics: [{ kind: 'mean-writer' }],
              selectors: [{ selector: { kind: 'max', by: 'value' }, as: 'peak' }],
            },
          },
        ],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: { reducers: registry, reducerImplementations: impls },
          },
        },
      ).rows,
    ).toEqual([
      { value: 1, mean: 1.5, peak: 2 },
      { value: 2, mean: 1.5, peak: 2 },
    ]);

    expect(() =>
      applyDataTransforms(
        [{ value: 1 }],
        [
          {
            kind: 'annotate',
            params: {
              metrics: [{ kind: 'stat-writer' }],
              selectors: [{ selector: { kind: 'max', by: 'value' }, as: 'stat' }],
            },
          },
        ],
        {
          context: {
            ...DEFAULT_DATA_TRANSFORM_CONTEXT,
            registries: { reducers: registry, reducerImplementations: impls },
          },
        },
      ),
    ).toThrow('data: reducer output field "stat" must not collide with an annotate selector output field');
    expect(collidedCalls).toBe(0);
  });

  it('大数据集 annotate 不触发参数展开栈溢出', () => {
    const largeRows: Array<DataRecord> = Array.from({ length: 150_000 }, (_, index) => ({ value: index % 10 }));
    const result = applyDataTransforms(largeRows, [
      { kind: 'annotate', params: { metrics: [{ kind: 'count', as: 'total' }] } },
    ]);

    expect(result.rows).toHaveLength(150_000);
    expect(result.rows[0].total).toBe(150_000);
  });
});
