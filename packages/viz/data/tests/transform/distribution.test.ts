import { describe, expect, it } from 'vitest';

import type { DataRecord } from '../../src';
import {
  applyDataTransforms,
  applyDataTransformsToDataView,
  attachSourceIndices,
  createDataView,
  DataTransformSchema,
  readSourceIndices,
  tagSourceIndex,
} from '../../src';

const densityOperation = (operation: unknown) => DataTransformSchema.parse(operation);

it.each([
  [1e-200, 0],
  [1e-310, 4],
  [1e-310, 39],
])('带宽 %s 时可表示的采样密度符合高斯核', (bandwidth, start) => {
  const result = applyDataTransforms(
    [{ v: 0 }],
    [
      {
        kind: 'density',
        params: {
          field: 'v',
          xAs: 'x',
          densityAs: 'd',
          bandwidth: { kind: 'value', value: bandwidth },
          extent: [start * bandwidth, (start + 1) * bandwidth],
          sampleCount: 2,
        },
      },
    ],
  );
  for (const [index, row] of result.rows.entries()) {
    const distance = start + index;
    const expected = Math.exp(-0.5 * distance ** 2 - Math.log(bandwidth)) / Math.sqrt(2 * Math.PI);
    expect(Number(row.d) / expected).toBeCloseTo(1, 11);
  }
});

it('自定义来源可只修改标记，也可以保留首行后再逐点打标', () => {
  const operation = densityOperation({
    kind: 'density',
    params: {
      field: 'v',
      xAs: 'x',
      densityAs: 'd',
      bandwidth: { kind: 'value', value: 1 },
      extent: [0, 1],
      sampleCount: 2,
    },
  });
  for (const skipFirst of [true, false]) {
    const result = applyDataTransforms(tagSourceIndex([{ v: 0 }, { v: 1 }]), [operation], {
      context: { groupProvenance: row => (skipFirst && row.x === 0 ? row : attachSourceIndices(row, [Number(row.x)])) },
    });
    expect(result.rows.map(readSourceIndices)).toEqual([skipFirst ? undefined : [0], [1]]);
  }
});

describe('bin 变换', () => {
  it.each([1e-13, 1e-310])('保留显式窄域上界 %s 并排除域外样本', upper => {
    const result = applyDataTransforms(
      [{ m: 0 }, { m: upper }, { m: 0.5 }],
      [{ kind: 'bin', params: { field: 'm', count: 1, extent: [0, upper] } }],
    );
    expect(result.rows).toMatchObject([{ binStart: 0, binEnd: upper, binCount: 2 }]);
  });

  it.each([{ count: 4 }, { step: 5e307 }])('跨度溢出时保留有限边界、中点与落箱结果 %o', strategy => {
    const rows = [-1e308, -5e307, 0, 5e307, 1e308].map(m => ({ m }));
    const result = applyDataTransforms(rows, [
      { kind: 'bin', params: { field: 'm', extent: [-1e308, 1e308], ...strategy } },
    ]);
    expect(result.rows.map(row => [row.binStart, row.binEnd, row.m, row.binCount])).toEqual([
      [-1e308, -5e307, -7.5e307, 1],
      [-5e307, 0, -2.5e307, 1],
      [0, 5e307, 2.5e307, 1],
      [5e307, 1e308, 7.5e307, 2],
    ]);
  });

  it('对同号大端点求中点时避免加法溢出', () => {
    const result = applyDataTransforms(
      [{ m: 1e308 }],
      [{ kind: 'bin', params: { field: 'm', count: 1, extent: [1e308, 1.6e308] } }],
    );
    expect(result.rows).toMatchObject([{ m: 1.3e308, binCount: 1 }]);
  });

  it('支持 count / step / thresholds 策略、共享归约指标与自定义输出字段', () => {
    const gapped: Array<DataRecord> = [{ m: 0 }, { m: 1 }, { m: 2 }, { m: 8 }, { m: 9 }, { m: 10 }];
    const countBins = applyDataTransforms(gapped, [{ kind: 'bin', params: { field: 'm', count: 10 } }]).rows;

    expect(countBins).toHaveLength(10);
    expect(countBins[0]).toMatchObject({ binStart: 0, binEnd: 1 });
    expect(countBins[9]).toMatchObject({ binStart: 9, binEnd: 10 });
    for (let index = 0; index < countBins.length - 1; index++) {
      expect(countBins[index].binEnd).toBe(countBins[index + 1].binStart);
    }
    expect(countBins.map(row => row.binCount)).toEqual([1, 1, 1, 0, 0, 0, 0, 0, 1, 2]);

    const stepFixed = applyDataTransforms(
      [{ m: 0 }, { m: 5 }, { m: 6 }, { m: 10 }, { m: 11 }],
      [{ kind: 'bin', params: { field: 'm', step: 6, extent: [0, 10] } }],
    ).rows;
    expect(stepFixed.map(row => [row.binStart, row.binEnd, row.binCount])).toEqual([
      [0, 6, 2],
      [6, 10, 2],
    ]);

    const thresholdBins = applyDataTransforms(
      [{ m: 5 }, { m: 15 }, { m: 25 }, { m: 35 }],
      [{ kind: 'bin', params: { field: 'm', thresholds: [10, 20, 30], extent: [0, 40] } }],
    ).rows;
    expect(thresholdBins.map(row => [row.binStart, row.binEnd, row.binCount])).toEqual([
      [0, 10, 1],
      [10, 20, 1],
      [20, 30, 1],
      [30, 40, 1],
    ]);

    const outOfRangeThresholds = applyDataTransforms(
      [{ m: 1 }, { m: 5 }, { m: 9 }],
      [{ kind: 'bin', params: { field: 'm', thresholds: [3, 100] } }],
    ).rows;
    expect(outOfRangeThresholds.map(row => [row.binStart, row.binEnd])).toEqual([
      [1, 3],
      [3, 9],
    ]);

    const metricRows = [
      { m: 1, w: 10 },
      { m: 2, w: 20 },
      { m: 8, w: 5 },
    ];
    const metricBins = applyDataTransforms(metricRows, [
      {
        kind: 'bin',
        params: {
          field: 'm',
          step: 5,
          startField: 'lo',
          endField: 'hi',
          metrics: [
            { kind: 'sum', field: 'w', as: 'total' },
            { kind: 'mean', field: 'w', as: 'avg' },
            { kind: 'min', field: 'w', as: 'minW' },
            { kind: 'max', field: 'w', as: 'maxW' },
          ],
        },
      },
    ]).rows;
    expect(metricBins).toEqual([
      { m: 3.5, lo: 1, hi: 6, total: 30, avg: 15, minW: 10, maxW: 20 },
      { m: 7, lo: 6, hi: 8, total: 5, avg: 5, minW: 5, maxW: 5 },
    ]);
    expect(metricBins[0]).not.toHaveProperty('binStart');
  });

  it('处理空数据、单值与浮点边界上界观测不丢失', () => {
    expect(applyDataTransforms([], [{ kind: 'bin', params: { field: 'm', count: 10 } }]).rows).toEqual([]);

    const single = applyDataTransforms([{ m: 5 }], [{ kind: 'bin', params: { field: 'm', count: 4 } }]).rows;
    expect(single.length).toBeGreaterThanOrEqual(1);
    expect(single.reduce((acc, row) => acc + (row.binCount as number), 0)).toBe(1);

    const floatStep = applyDataTransforms(
      Array.from({ length: 11 }, (_, index) => ({ v: index * 0.1 })),
      [{ kind: 'bin', params: { field: 'v', step: 0.1, extent: [0, 1] } }],
    ).rows;
    expect(floatStep.reduce((acc, row) => acc + (row.binCount as number), 0)).toBe(11);

    const floatCount = applyDataTransforms(
      Array.from({ length: 8 }, (_, index) => ({ v: index })),
      [{ kind: 'bin', params: { field: 'v', count: 3, extent: [0, 7] } }],
    ).rows;
    expect(floatCount.reduce((acc, row) => acc + (row.binCount as number), 0)).toBe(8);
  });

  it('支持空 groupBy、分层复合分组模型保留以及每箱组级来源索引', () => {
    const simple = [{ value: 3 }, { value: 1 }, { value: 2 }];
    expect(applyDataTransforms(simple, [{ kind: 'bin', params: { field: 'value', groupBy: [] } }]).rows).toEqual(
      applyDataTransforms(simple, [{ kind: 'bin', params: { field: 'value' } }]).rows,
    );

    const view = createDataView(
      [
        { team: 'B', item: 'x', value: 10 },
        { team: 'A', item: 'x', value: 100 },
        { team: 'B', item: 'y', value: 30 },
        { team: 'B', item: 'x', value: 20 },
        { team: 'A', item: 'x', value: 200 },
        { team: 'B', item: 'y', value: 50 },
      ],
      [
        { name: 'team', type: 'categorical' },
        { name: 'item', type: 'categorical' },
        { name: 'value', type: 'continuous' },
      ],
    );
    const groupedView = applyDataTransformsToDataView(view, [
      { kind: 'bin', params: { field: 'value', groupBy: ['team', 'item'], count: 2, nice: false } },
    ]).dataView;
    expect(groupedView.rows.map(row => [row.team, row.item, row.binStart, row.binEnd, row.binCount])).toEqual([
      ['B', 'x', 10, 15, 1],
      ['B', 'x', 15, 20, 1],
      ['B', 'y', 30, 40, 1],
      ['B', 'y', 40, 50, 1],
      ['A', 'x', 100, 150, 1],
      ['A', 'x', 150, 200, 1],
    ]);
    expect(groupedView.model).toEqual([
      ...view.model,
      { name: 'binStart', type: 'continuous' },
      { name: 'binEnd', type: 'continuous' },
      { name: 'binCount', type: 'continuous' },
    ]);

    const tagged = tagSourceIndex([
      { team: 'B', value: 0 },
      { team: 'A', value: 10 },
      { team: 'B', value: 10 },
      { team: 'A', value: 3 },
    ]);
    const sharedExtent = applyDataTransforms(tagged, [
      { kind: 'bin', params: { field: 'value', groupBy: ['team'], extent: [0, 10], step: 2 } },
    ]).rows;
    expect(sharedExtent.map(readSourceIndices)).toEqual([
      [0],
      undefined,
      undefined,
      undefined,
      [2],
      undefined,
      [3],
      undefined,
      undefined,
      [1],
    ]);
  });
});

describe('density 变换', () => {
  const rows: Array<DataRecord> = [
    { species: 'setosa', value: 0 },
    { species: 'setosa', value: 4 },
    { species: 'virginica', value: 10 },
    { species: 'virginica', value: 14 },
  ];

  it('支持显式带宽与默认 Silverman 带宽并输出升序有限密度样本', () => {
    const explicit = applyDataTransforms(rows.slice(0, 2), [
      densityOperation({
        kind: 'density',
        params: {
          field: 'value',
          bandwidth: { kind: 'value', value: 2 },
          sampleCount: 5,
          extent: [0, 8],
          xAs: 'densityX',
          densityAs: 'density',
        },
      }),
    ]).rows;

    expect(explicit.map(row => row.densityX)).toEqual([0, 2, 4, 6, 8]);
    expect(
      explicit.every(row => typeof row.density === 'number' && Number.isFinite(row.density) && row.density >= 0),
    ).toBe(true);
    expect(explicit[0].density).toBeCloseTo(explicit[2].density as number, 6);
    expect(explicit[1].density).toBeGreaterThan(explicit[4].density as number);

    const silverman = applyDataTransforms(
      [{ value: 0 }, { value: 1 }, { value: 2 }, { value: 4 }, { value: 8 }],
      [densityOperation({ kind: 'density', params: { field: 'value', xAs: 'densityX', densityAs: 'density' } })],
    ).rows;
    expect(silverman).toHaveLength(64);
    expect(silverman[0].densityX).toBeLessThan(0);
    for (let index = 1; index < silverman.length; index++) {
      expect(silverman[index].densityX as number).toBeGreaterThan(silverman[index - 1].densityX as number);
    }
    expect(silverman.every(row => Number.isFinite(row.density))).toBe(true);
  });

  it('独立计算分组密度，并处理单值、同值与不可计算 Silverman 带宽边界', () => {
    const grouped = applyDataTransforms(rows, [
      densityOperation({
        kind: 'density',
        params: {
          field: 'value',
          groupBy: ['species'],
          bandwidth: { kind: 'value', value: 2 },
          sampleCount: 3,
          xAs: 'densityX',
          densityAs: 'density',
        },
      }),
    ]).rows;
    expect(grouped).toHaveLength(6);
    expect(grouped.map(row => Object.keys(row).sort())).toEqual(
      Array.from({ length: 6 }, () => ['density', 'densityX', 'species']),
    );

    const single = applyDataTransforms(
      [{ value: 5 }],
      [
        densityOperation({
          kind: 'density',
          params: { field: 'value', bandwidth: { kind: 'value', value: 1 }, sampleCount: 3, xAs: 'x', densityAs: 'd' },
        }),
      ],
    ).rows;
    expect(single.map(row => row.x)).toEqual([2, 5, 8]);
    expect(single[1].d).toBeGreaterThan(single[0].d as number);

    const identical = applyDataTransforms(
      [{ value: 4 }, { value: 4 }],
      [
        densityOperation({
          kind: 'density',
          params: { field: 'value', bandwidth: { kind: 'value', value: 2 }, sampleCount: 2, xAs: 'x', densityAs: 'd' },
        }),
      ],
    ).rows;
    expect(identical.map(row => row.x)).toEqual([-2, 10]);

    expect(() =>
      applyDataTransforms(
        [{ value: 5 }],
        [densityOperation({ kind: 'density', params: { field: 'value', xAs: 'x', densityAs: 'd' } })],
      ),
    ).toThrow(/bandwidth|sample/i);
    expect(() =>
      applyDataTransforms(
        [{ value: 5 }, { value: 5 }],
        [densityOperation({ kind: 'density', params: { field: 'value', xAs: 'x', densityAs: 'd' } })],
      ),
    ).toThrow(/bandwidth|identical/i);
    expect(() =>
      applyDataTransforms(
        [{ value: 'NA' }],
        [densityOperation({ kind: 'density', params: { field: 'value', xAs: 'x', densityAs: 'd' } })],
      ),
    ).toThrow(/finite/i);
  });

  it('为每个采样点独立挂载组级来源索引，并支持自定义 groupProvenance 回调', () => {
    const out = applyDataTransforms(tagSourceIndex(rows), [
      densityOperation({
        kind: 'density',
        params: {
          field: 'value',
          groupBy: ['species'],
          bandwidth: { kind: 'value', value: 2 },
          sampleCount: 2,
          xAs: 'densityX',
          densityAs: 'density',
        },
      }),
    ]).rows;
    expect(readSourceIndices(out[0])).toEqual([0, 1]);
    expect(readSourceIndices(out[2])).toEqual([2, 3]);
    expect(readSourceIndices(out[0])).not.toBe(readSourceIndices(out[1]));

    let calls = 0;
    const custom = applyDataTransforms(
      rows,
      [
        densityOperation({
          kind: 'density',
          params: {
            field: 'value',
            groupBy: ['species'],
            bandwidth: { kind: 'value', value: 2 },
            sampleCount: 3,
            xAs: 'x',
            densityAs: 'density',
          },
        }),
      ],
      {
        context: {
          groupProvenance: (point, members) => ({ ...point, ordinal: ++calls, firstMember: members[0].value }),
        },
      },
    ).rows;
    expect(custom.map(row => [row.ordinal, row.firstMember])).toEqual([
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 10],
      [5, 10],
      [6, 10],
    ]);
  });
});
