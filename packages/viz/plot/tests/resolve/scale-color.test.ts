import type { IRScope } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { PlotsLoweringOptions } from '../../src/pipeline/expand';
import { lowerPlotWithDataArtifact } from '../../src/pipeline/expand/lower';
import type { IRPlot } from '../../src/schemas';
import { PlotSchema } from '../../src/schemas';
import { measureLabel } from '../helpers/text-measurement';

const cartOpts: PlotsLoweringOptions = { layout: { width: 480, height: 300 } };

const expandOf = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = {},
): IRScope =>
  lowerPlotWithDataArtifact(spec, datasets, { textMeasurer: measureLabel, ...cartOpts, ...options }).child as IRScope;

const firstLayer = (
  spec: IRPlot,
  datasets: Record<string, Array<Record<string, unknown>>>,
  options: PlotsLoweringOptions = {},
): IRScope => expandOf(spec, datasets, options).children[0] as IRScope;

const nodeFills = (layer: IRScope): Array<string | undefined> => {
  const out: Array<string | undefined> = [];

  const walk = (children: ReadonlyArray<unknown>, inheritedFill: string | undefined): void => {
    for (const child of children) {
      const node = child as {
        type?: string;
        children?: ReadonlyArray<unknown>;
        defaults?: { node?: { style?: { fill?: string } } };
        style?: { fill?: string };
      };
      if (node.type === 'node') out.push(node.style?.fill ?? inheritedFill);
      else if (node.type === 'scope' && node.children)
        walk(node.children, node.defaults?.node?.style?.fill ?? inheritedFill);
    }
  };

  walk(layer.children, undefined);

  return out;
};

const pointSpec = (colorScale: Record<string, unknown>, defaultPlot?: IRPlot['defaultPlot']): IRPlot =>
  PlotSchema.parse({
    namespace: 'plot',
    type: 'plot',
    data: { reference: 'd' },
    scales: [
      { type: 'linear', name: 'x' },
      { type: 'linear', name: 'y' },
      { ...colorScale, name: 'col' },
    ],
    coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
    marks: [
      {
        type: 'point',
        encodings: { color: { field: 'v', scale: 'col' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
      },
    ],
    defaultPlot,
  });

describe('连续颜色比例尺（sequential / diverging）与 Plot scheme 消费', () => {
  it('sequential 按 scheme 取色，区分 blues 与默认 viridis，并支持 interval 逐项着色', () => {
    const data = [
      { x: 0, y: 0, v: 0 },
      { x: 1, y: 1, v: 50 },
      { x: 2, y: 2, v: 100 },
    ];
    const viridis = nodeFills(firstLayer(pointSpec({ type: 'sequential', domain: [0, 100] }), { d: data }));
    const blues = nodeFills(
      firstLayer(pointSpec({ type: 'sequential', domain: [0, 100], scheme: 'blues' }), { d: data }),
    );

    expect(viridis).toHaveLength(3);
    expect(viridis.every(f => typeof f === 'string' && f.length > 0)).toBe(true);
    expect(viridis[0]).not.toEqual(viridis[2]);
    expect(blues[2]).not.toEqual(viridis[2]);

    const barSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'band', name: 'x' },
        { type: 'linear', name: 'y' },
        { type: 'sequential', name: 'col', domain: [0, 9] },
      ],
      coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
      marks: [
        {
          type: 'interval',
          encodings: { color: { field: 'v', scale: 'col' }, position: { x: { field: 'cat' }, y: { field: 'v' } } },
        },
      ],
    });
    const barFills = nodeFills(
      firstLayer(barSpec, {
        d: [
          { cat: 'a', v: 1 },
          { cat: 'b', v: 5 },
          { cat: 'c', v: 9 },
        ],
      }),
    );
    expect(barFills).toHaveLength(3);
    expect(barFills[0]).not.toEqual(barFills[2]);
  });

  it('diverging 中点淡色两端异色，显式 range 覆盖 scheme 并规范化为 hex', () => {
    const data = [
      { x: 0, y: 0, v: -100 },
      { x: 1, y: 1, v: 0 },
      { x: 2, y: 2, v: 100 },
    ];
    const divFills = nodeFills(
      firstLayer(pointSpec({ type: 'diverging', domain: [-100, 0, 100], scheme: 'rdbu' }), { d: data }),
    );
    expect(divFills[0]).not.toEqual(divFills[2]);
    expect(divFills[1]).not.toEqual(divFills[0]);
    expect(divFills[1]).not.toEqual(divFills[2]);

    const rangeSeq = nodeFills(
      firstLayer(
        pointSpec({
          type: 'sequential',
          domain: [0, 100],
          scheme: 'unregistered.scheme',
          range: ['#123456', '#abcdef'],
        }),
        {
          d: [
            { x: 0, y: 0, v: 0 },
            { x: 1, y: 1, v: 100 },
          ],
        },
      ),
    );
    expect(rangeSeq[0]?.toLowerCase()).toBe('#123456');
    expect(rangeSeq[1]?.toLowerCase()).toBe('#abcdef');

    const rangeDiv = nodeFills(
      firstLayer(
        pointSpec({
          type: 'diverging',
          domain: [-100, 0, 100],
          scheme: 'unregistered.diverging',
          range: ['#112233', '#ffffff', '#cc3311'],
        }),
        { d: data },
      ),
    );
    expect(rangeDiv[0]?.toLowerCase()).toBe('#112233');
    expect(rangeDiv[1]?.toLowerCase()).toBe('#ffffff');
    expect(rangeDiv[2]?.toLowerCase()).toBe('#cc3311');
  });

  it('自定义连续插值保留 alpha，theme scheme 透传 options.colorSchemes，未注册 scheme 报错', () => {
    const data = [
      { x: 0, y: 0, v: -100 },
      { x: 1, y: 1, v: 0 },
      { x: 2, y: 2, v: 100 },
    ];
    const alphaPaint = 'rgba(10,20,30,0.25)';
    expect(
      nodeFills(
        firstLayer(
          pointSpec({ type: 'sequential', domain: [-100, 100], scheme: 'transparent' }),
          { d: data },
          { colorSchemes: { transparent: () => alphaPaint } },
        ),
      )[0],
    ).toBe(alphaPaint);

    const colorSchemes = {
      'theme-sequential': (t: number): string => (t < 0.5 ? '#102030' : '#d0e0f0'),
      'theme-diverging': (t: number): string => (t < 0.5 ? '#ff0000' : t > 0.5 ? '#0000ff' : '#ffffff'),
    };
    const sequential = nodeFills(
      firstLayer(
        pointSpec({ type: 'sequential', domain: [-100, 100] }, { palette: { sequential: 'theme-sequential' } }),
        { d: data },
        { colorSchemes },
      ),
    );
    const diverging = nodeFills(
      firstLayer(
        pointSpec({ type: 'diverging', domain: [-100, 0, 100] }, { palette: { diverging: 'theme-diverging' } }),
        { d: data },
        { colorSchemes },
      ),
    );
    expect(sequential[0]).not.toEqual(sequential[2]);
    expect(diverging[0]).not.toEqual(diverging[1]);
    expect(diverging[1]).not.toEqual(diverging[2]);

    expect(() =>
      firstLayer(
        pointSpec({ type: 'sequential', domain: [-100, 100] }, { palette: { sequential: 'missing-theme-scheme' } }),
        { d: data },
      ),
    ).toThrow('unknown color scheme "missing-theme-scheme"');
  });

  it('省略 domain 时按样本提取推断 sequential/diverging 范围，转发 nice 与 clamp 至映射求值', () => {
    const seqFills = nodeFills(
      firstLayer(pointSpec({ type: 'sequential' }), {
        d: [
          { x: 0, y: 0, v: 3 },
          { x: 1, y: 1, v: 7 },
          { x: 2, y: 2, v: 11 },
        ],
      }),
    );
    expect(seqFills[0]).not.toEqual(seqFills[2]);

    const divFills = nodeFills(
      firstLayer(pointSpec({ type: 'diverging' }), {
        d: [
          { x: 0, y: 0, v: -4 },
          { x: 1, y: 1, v: 0 },
          { x: 2, y: 2, v: 4 },
        ],
      }),
    );
    expect(divFills[0]).not.toEqual(divFills[2]);

    const niceData = [
      { x: 0, y: 0, v: 0 },
      { x: 1, y: 1, v: 50 },
      { x: 2, y: 2, v: 100 },
    ];
    expect(
      nodeFills(
        firstLayer(pointSpec({ type: 'sequential', domain: [1.3, 98.7], range: ['#000000', '#ffffff'], nice: true }), {
          d: niceData,
        }),
      ),
    ).toEqual(
      nodeFills(
        firstLayer(pointSpec({ type: 'sequential', domain: [0, 100], range: ['#000000', '#ffffff'] }), { d: niceData }),
      ),
    );

    const sentinel = (t: number): string => (t < 0 ? '#111111' : t > 1 ? '#eeeeee' : '#777777');
    const clampData = [
      { x: 0, y: 0, v: -20 },
      { x: 1, y: 1, v: 0 },
      { x: 2, y: 2, v: 40 },
    ];
    expect(
      nodeFills(
        firstLayer(
          pointSpec({ type: 'diverging', domain: [-10, 0, 20], scheme: 'sentinel' }),
          { d: clampData },
          { colorSchemes: { sentinel } },
        ),
      ),
    ).toEqual(['#111111', '#777777', '#eeeeee']);
    expect(
      nodeFills(
        firstLayer(
          pointSpec({ type: 'diverging', domain: [-10, 0, 20], scheme: 'sentinel', clamp: true }),
          { d: clampData },
          { colorSchemes: { sentinel } },
        ),
      ),
    ).toEqual(['#777777', '#777777', '#777777']);
  });

  it('temporal 字段支持 sequential 时间渐变取色，拒绝 diverging', () => {
    const makeTemporalSpec = (type: 'sequential' | 'diverging') =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'linear', name: 'x' },
          { type: 'linear', name: 'y' },
          { type, name: 'col' },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [
          {
            type: 'point',
            encodings: { color: { field: 'date', scale: 'col' }, position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
      });
    const data = [
      { x: 0, y: 0, date: '2024-01-01' },
      { x: 1, y: 1, date: '2024-06-01' },
      { x: 2, y: 2, date: '2024-12-01' },
    ];

    const fills = nodeFills(firstLayer(makeTemporalSpec('sequential'), { d: data }));
    expect(fills).toHaveLength(3);
    expect(fills[0]).not.toEqual(fills[2]);

    expect(() => expandOf(makeTemporalSpec('diverging'), { d: data })).toThrow();
  });
});

describe('离散化颜色比例尺（quantize / threshold / quantile）与 scheme 采样', () => {
  it('quantize 按 scheme 采档并支持省略 domain 与显式 range 覆盖', () => {
    const fiveData = [10, 30, 50, 70, 90].map((v, i) => ({ x: i, y: i, v }));
    const fills = nodeFills(
      firstLayer(pointSpec({ type: 'quantize', domain: [0, 100], count: 5, scheme: 'blues' }), { d: fiveData }),
    );
    expect(fills).toHaveLength(5);
    expect(fills.every(f => typeof f === 'string' && /^#[0-9a-fA-F]{6}$/.test(f))).toBe(true);
    expect(new Set(fills).size).toBe(5);

    const inferred = nodeFills(
      firstLayer(pointSpec({ type: 'quantize', count: 5 }), {
        d: [
          { x: 0, y: 0, v: 0 },
          { x: 1, y: 1, v: 50 },
          { x: 2, y: 2, v: 100 },
        ],
      }),
    );
    expect(inferred[0]).not.toEqual(inferred[2]);

    const rangeOverride = nodeFills(
      firstLayer(
        pointSpec({ type: 'quantize', domain: [0, 100], scheme: 'blues', range: ['#111111', '#999999', '#eeeeee'] }),
        {
          d: [
            { x: 0, y: 0, v: 10 },
            { x: 1, y: 1, v: 90 },
          ],
        },
      ),
    );
    expect(rangeOverride.map(f => f?.toLowerCase())).toEqual(['#111111', '#eeeeee']);
  });

  it('threshold 支持显式 range 与省略 range 按 breakpoints+1 采档', () => {
    const data = [
      { x: 0, y: 0, v: 50 },
      { x: 1, y: 1, v: 70 },
      { x: 2, y: 2, v: 90 },
    ];
    const explicit = nodeFills(
      firstLayer(pointSpec({ type: 'threshold', breakpoints: [60, 80], range: ['#e74c3c', '#f1c40f', '#2ecc71'] }), {
        d: data,
      }),
    );
    expect(explicit.map(f => f?.toLowerCase())).toEqual(['#e74c3c', '#f1c40f', '#2ecc71']);

    const sampled = nodeFills(
      firstLayer(pointSpec({ type: 'threshold', breakpoints: [60, 80], scheme: 'reds' }), { d: data }),
    );
    expect(sampled).toHaveLength(3);
    expect(new Set(sampled).size).toBe(3);
  });

  it('quantile 从样本切分等频分档并采样 scheme', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 100, 200, 300, 400];
    const data = values.map((v, i) => ({ x: i, y: i, v }));
    const fills = nodeFills(firstLayer(pointSpec({ type: 'quantile', count: 4, scheme: 'viridis' }), { d: data }));

    expect(fills).toHaveLength(12);
    expect(new Set(fills).size).toBe(4);

    const counts = new Map<string | undefined, number>();
    for (const f of fills) counts.set(f, (counts.get(f) ?? 0) + 1);
    for (const c of counts.values()) expect(Math.abs(c - 3)).toBeLessThanOrEqual(1);
  });

  // TODO(@retikz/data): 下沉至 packages/viz/data/tests/scale/mapping.test.ts 后移除（当前 @retikz/data 尚未覆盖这两处长度校验）
  it('threshold 与 quantile 拒绝长度不匹配的 range', () => {
    const data = [
      { x: 0, y: 0, v: 50 },
      { x: 1, y: 1, v: 90 },
    ];
    expect(() =>
      expandOf(pointSpec({ type: 'threshold', breakpoints: [60, 80], range: ['#a', '#b'] }), { d: data }),
    ).toThrow();
    expect(() => firstLayer(pointSpec({ type: 'quantile', count: 5, range: ['#111', '#eee'] }), { d: data })).toThrow(
      /range\.length|range length/,
    );
  });
});
