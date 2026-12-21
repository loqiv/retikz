import { DEFAULT_EPSILON } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import type { DataRecord } from '../../src';
import { applyDataTransforms } from '../../src';

const SALES: Array<DataRecord> = [
  { month: 'Jan', product: 'A', revenue: 3 },
  { month: 'Jan', product: 'B', revenue: 5 },
  { month: 'Feb', product: 'A', revenue: 2 },
  { month: 'Feb', product: 'B', revenue: 4 },
];

it('有限正数之和溢出时保留份额、分组百分比和堆叠边界', () => {
  const rows = [
    { g: 'a', v: 1e308 },
    { g: 'a', v: 1e308 },
  ];
  const shares = applyDataTransforms(rows, [{ kind: 'normalize', params: { field: 'v' } }]);
  expect(shares.rows.map(row => row.v)).toEqual([0.5, 0.5]);
  const groups = applyDataTransforms(
    [...rows, { g: 'b', v: 3 }],
    [{ kind: 'normalize', params: { field: 'v', groupBy: ['g'], basis: 'percent' } }],
  );
  expect(groups.rows.map(row => row.v)).toEqual([50, 50, 100]);
  const stack = applyDataTransforms(rows, [{ kind: 'stack', params: { y: 'v', offset: 'normalize' } }]);
  expect(stack.rows.map(row => [row.y0, row.y1])).toEqual([
    [0, 0.5],
    [0.5, 1],
  ]);
});

describe('stack 变换', () => {
  it('按分组累积 y0/y1、处理单链累积、自定义输出字段与重复行引用', () => {
    const out = applyDataTransforms(SALES, [
      { kind: 'stack', params: { x: 'month', y: 'revenue', groupBy: 'product' } },
    ]).rows;
    expect(out[0]).toMatchObject({ month: 'Jan', product: 'A', y0: 0, y1: 3 });
    expect(out[1]).toMatchObject({ month: 'Jan', product: 'B', y0: 3, y1: 8 });
    expect(out[2]).toMatchObject({ month: 'Feb', product: 'A', y0: 0, y1: 2 });
    expect(out[3]).toMatchObject({ month: 'Feb', product: 'B', y0: 2, y1: 6 });

    const singleChain = applyDataTransforms(
      [
        { label: 'A', value: 3 },
        { label: 'B', value: 5 },
        { label: 'C', value: 2 },
      ],
      [{ kind: 'stack', params: { y: 'value', startField: 'a0', endField: 'a1' } }],
    ).rows;
    expect(singleChain.map(row => [row.a0, row.a1])).toEqual([
      [0, 3],
      [3, 8],
      [8, 10],
    ]);
    expect(singleChain[0]).not.toHaveProperty('y0');

    const sharedRow = { v: 2 };
    expect(
      applyDataTransforms([sharedRow, sharedRow], [{ kind: 'stack', params: { y: 'v' } }]).rows.map(({ y0, y1 }) => [
        y0,
        y1,
      ]),
    ).toEqual([
      [0, 2],
      [2, 4],
    ]);

    const withMissing = applyDataTransforms(
      [
        { x: 'a', s: 'A', v: 3 },
        { x: 'a', s: 'B' },
      ],
      [{ kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's' } }],
    ).rows;
    expect(withMissing[1]).toMatchObject({ y0: 3, y1: 3 });
  });

  it('支持 normalize / diverging / center / overlap 偏移模式并拒绝 normalize 负值', () => {
    const pair = [
      { x: 'a', s: 'A', v: 2 },
      { x: 'a', s: 'B', v: 6 },
    ];

    expect(
      applyDataTransforms(pair, [
        { kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'normalize' } },
      ]).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 0.25],
      [0.25, 1],
    ]);
    expect(
      applyDataTransforms(
        [
          { x: 'a', s: 'A', v: Number.NaN },
          { x: 'a', s: 'B', v: Number.POSITIVE_INFINITY },
          { x: 'a', s: 'C', v: 2 },
        ],
        [{ kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'normalize' } }],
      ).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 0],
      [0, 0],
      [0, 1],
    ]);
    expect(() =>
      applyDataTransforms(
        [
          { x: 'a', s: 'A', v: 3 },
          { x: 'a', s: 'B', v: -1 },
        ],
        [{ kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'normalize' } }],
      ),
    ).toThrow(/stack.*normalize.*negative.*v/i);

    expect(
      applyDataTransforms(
        [
          { x: 'a', s: 'A', v: 3 },
          { x: 'a', s: 'B', v: -2 },
          { x: 'a', s: 'C', v: 4 },
        ],
        [{ kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'diverging' } }],
      ).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 3],
      [-2, 0],
      [3, 7],
    ]);

    expect(
      applyDataTransforms(pair, [
        { kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'center' } },
      ]).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [-4, -2],
      [-2, 4],
    ]);

    expect(
      applyDataTransforms(pair, [
        { kind: 'stack', params: { x: 'x', y: 'v', groupBy: 's', offset: 'overlap' } },
      ]).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 2],
      [0, 6],
    ]);
  });

  it('先排序再堆叠时遵循排序后的系列出现顺序', () => {
    const out = applyDataTransforms(SALES, [
      { kind: 'sort', params: { field: 'product', order: 'descending' } },
      { kind: 'stack', params: { x: 'month', y: 'revenue', groupBy: 'product' } },
    ]).rows;
    expect(out.find(row => row.month === 'Jan' && row.product === 'B')).toMatchObject({ y0: 0, y1: 5 });
  });
});

describe('normalize 变换', () => {
  it('与汇总共用缺失键和对象键规则，按原行序回填多字段分组占比', () => {
    const keys = [undefined, { a: 1 }, NaN, '{"a":1}', null, { a: 1 }, Infinity, -Infinity];
    const rows = keys.map((key, id) => ({ id, region: 'A', key, v: 1 }));
    rows.push({ id: 8, region: 'B', key: null, v: 1 });
    const groupBy = ['region', 'key'];
    const summary = applyDataTransforms(rows, [
      { kind: 'summarize', params: { groupBy, metrics: [{ kind: 'count', as: 'n' }] } },
    ]);
    expect(summary.rows.map(row => row.n)).toEqual([5, 2, 1, 1]);
    const result = applyDataTransforms(rows, [{ kind: 'normalize', params: { groupBy, field: 'v', as: 'share' } }]);
    expect(result.rows.map(row => row.id)).toEqual(rows.map(row => row.id));
    expect(result.rows.map(row => row.share)).toEqual([0.2, 0.5, 0.2, 1, 0.2, 0.5, 0.2, 0.2, 1]);
  });

  const REVENUE: Array<DataRecord> = [
    { quarter: 'Q1', product: 'A', amount: 3 },
    { quarter: 'Q1', product: 'B', amount: 1 },
    { quarter: 'Q2', product: 'A', amount: 5 },
    { quarter: 'Q2', product: 'B', amount: 5 },
  ];

  it('支持组内与全局的 fraction / percent 归一化、原位覆盖、零总和与非有限值处理', () => {
    const percent = applyDataTransforms(REVENUE, [
      { kind: 'normalize', params: { field: 'amount', groupBy: ['quarter'], basis: 'percent', as: 'share' } },
    ]).rows;
    expect(percent[0]).toMatchObject({ amount: 3, share: 75 });
    expect(percent[1]).toMatchObject({ amount: 1, share: 25 });
    expect(percent[2]).toMatchObject({ share: 50 });
    expect(percent[3]).toMatchObject({ share: 50 });

    const fraction = applyDataTransforms(REVENUE, [
      { kind: 'normalize', params: { field: 'amount', groupBy: ['quarter'], as: 'frac' } },
    ]).rows;
    expect(fraction[0].frac).toBeCloseTo(0.75, 9);

    const inplace = applyDataTransforms(
      [
        { g: 'x', v: 2 },
        { g: 'x', v: 2 },
      ],
      [{ kind: 'normalize', params: { field: 'v', groupBy: ['g'] } }],
    ).rows;
    expect(inplace[0].v).toBeCloseTo(0.5, 9);

    const global = applyDataTransforms(
      [{ v: 1 }, { v: 3 }],
      [{ kind: 'normalize', params: { field: 'v', basis: 'percent', as: 's' } }],
    ).rows;
    expect(global.map(row => row.s)).toEqual([25, 75]);

    const zeroSum = applyDataTransforms(
      [
        { g: 'z', v: 0 },
        { g: 'z', v: 0 },
      ],
      [{ kind: 'normalize', params: { field: 'v', groupBy: ['g'], as: 's' } }],
    ).rows;
    expect(zeroSum.every(row => row.s === 0)).toBe(true);

    const nonFinite = applyDataTransforms(
      [
        { g: 'x', v: Number.NaN },
        { g: 'x', v: Number.NEGATIVE_INFINITY },
        { g: 'x', v: 2 },
      ],
      [{ kind: 'normalize', params: { field: 'v', groupBy: ['g'], as: 'share' } }],
    ).rows;
    expect(nonFinite.map(row => row.share)).toEqual([0, 0, 1]);
  });

  it('拒绝负值，并可与 stack 串联形成百分比堆叠', () => {
    expect(() =>
      applyDataTransforms(
        [
          { g: 'x', v: 3 },
          { g: 'x', v: -1 },
        ],
        [{ kind: 'normalize', params: { field: 'v', groupBy: ['g'], as: 'share' } }],
      ),
    ).toThrow(/normalize.*negative.*v/i);

    const stacked = applyDataTransforms(REVENUE, [
      { kind: 'normalize', params: { field: 'amount', groupBy: ['quarter'], basis: 'percent', as: 'share' } },
      { kind: 'stack', params: { x: 'quarter', y: 'share', groupBy: 'product' } },
    ]).rows;
    for (const quarter of ['Q1', 'Q2']) {
      const top = Math.max(...stacked.filter(row => row.quarter === quarter).map(row => row.y1 as number));
      expect(top).toBeCloseTo(100, 9);
    }
  });
});

describe('derive-interval 变换', () => {
  it('支持双字段与基线派生区间、自定义输出字段，且逐行独立区别于 stack', () => {
    const twoField = applyDataTransforms(
      [
        { task: 'A', start: 1, end: 5 },
        { task: 'B', start: 3, end: 9 },
      ],
      [{ kind: 'derive-interval', params: { startFrom: 'start', endFrom: 'end', startField: 'lo', endField: 'hi' } }],
    ).rows;
    expect(twoField.map(row => [row.lo, row.hi])).toEqual([
      [1, 5],
      [3, 9],
    ]);

    expect(
      applyDataTransforms([{ v: 8 }], [{ kind: 'derive-interval', params: { from: 'v', baseline: 2 } }]).rows[0],
    ).toMatchObject({ y0: 2, y1: 8 });

    const rows = [
      { x: 'a', v: 3 },
      { x: 'a', v: 5 },
    ];
    expect(
      applyDataTransforms(rows, [{ kind: 'derive-interval', params: { from: 'v' } }]).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 3],
      [0, 5],
    ]);
    expect(
      applyDataTransforms(rows, [{ kind: 'stack', params: { x: 'x', y: 'v' } }]).rows.map(row => [row.y0, row.y1]),
    ).toEqual([
      [0, 3],
      [3, 8],
    ]);
  });
});

describe('jitter 变换', () => {
  const SAMPLES: Array<DataRecord> = [
    { dose: 1, r: 10 },
    { dose: 1, r: 12 },
    { dose: 2, r: 8 },
  ];

  it('相同种子确定复现且偏移在 ±amount 内，不同种子产生不同偏移', () => {
    const op = { kind: 'jitter', params: { axis: 'x', xField: 'dose', amount: 0.3, seed: 42 } } as const;
    const a = applyDataTransforms(SAMPLES, [op]).rows;
    const b = applyDataTransforms(SAMPLES, [op]).rows;
    const c = applyDataTransforms(SAMPLES, [
      { kind: 'jitter', params: { axis: 'x', xField: 'dose', amount: 0.3, seed: 99 } },
    ]).rows;

    expect(a.map(row => row.dose)).toEqual(b.map(row => row.dose));
    expect(a.map(row => row.dose)).not.toEqual(c.map(row => row.dose));
    expect(a.map(row => row.r)).toEqual(SAMPLES.map(row => row.r));
    a.forEach((row, index) => {
      expect(Math.abs((row.dose as number) - (SAMPLES[index].dose as number))).toBeLessThanOrEqual(
        0.3 + DEFAULT_EPSILON,
      );
    });
  });

  it('支持 axis 为 y / both、amount 为 0 恒等以及跳过非有限值', () => {
    expect(
      applyDataTransforms(SAMPLES, [
        { kind: 'jitter', params: { axis: 'x', xField: 'dose', amount: 0, seed: 9 } },
      ]).rows.map(row => row.dose),
    ).toEqual(SAMPLES.map(row => row.dose));

    const yOnly = applyDataTransforms(
      [{ dose: 1, metric: 10 }],
      [{ kind: 'jitter', params: { axis: 'y', yField: 'metric', amount: 0.5, seed: 7 } }],
    ).rows;
    expect(yOnly[0].dose).toBe(1);
    expect(yOnly[0].metric).not.toBe(10);
    expect(Math.abs((yOnly[0].metric as number) - 10)).toBeLessThanOrEqual(0.5 + DEFAULT_EPSILON);

    const both = applyDataTransforms(
      [{ x: 0, y: 0 }],
      [{ kind: 'jitter', params: { axis: 'both', amount: 1, seed: 3 } }],
    ).rows;
    expect(both[0].x).not.toBe(0);
    expect(both[0].y).not.toBe(0);

    const nonFinite = applyDataTransforms(
      [{ dose: 'NA', r: 1 }],
      [{ kind: 'jitter', params: { axis: 'x', xField: 'dose', amount: 1, seed: 0 } }],
    ).rows;
    expect(nonFinite[0].dose).toBe('NA');
  });
});
