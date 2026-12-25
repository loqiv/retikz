import { describe, expect, it } from 'vitest';
import { number, strictObject } from 'zod';

import { RetikzDataError } from '../../src/error';
import type { ScaleResolution } from '../../src/scale';
import {
  BUILTIN_BINNED_DATA_SCALES,
  BUILTIN_CATEGORICAL_DATA_SCALES,
  BUILTIN_CONTINUOUS_DATA_SCALES,
  BUILTIN_GRADIENT_DATA_SCALES,
  BuiltinDataScale,
  defineScale,
  isBuiltinBinnedDataScale,
  isBuiltinCategoricalDataScale,
  isBuiltinContinuousDataScale,
  isBuiltinDataScale,
  isBuiltinGradientDataScale,
  parseScaleOperation,
  resolveScale,
  resolveScaleRegistry,
} from '../../src/scale';

describe('宿主无关的值映射', () => {
  it('稀疏比例尺声明与入口补全后的声明具有相同的外推和分类映射行为', () => {
    const power = { kind: 'pow', domain: [0, 2], range: [0, 1] };
    const ordinal = { kind: 'ordinal', domain: ['a', 'b'], range: [1, 2, 3], params: { offset: 1 } };

    for (const operation of [power, parseScaleOperation(power)]) {
      expect(resolveScale(operation).map(4)).toBe(4);
    }
    for (const operation of [ordinal, parseScaleOperation(ordinal)]) {
      const scale = resolveScale(operation);
      expect([scale.map('a'), scale.map('b'), scale.map('c')]).toEqual([2, 3, undefined]);
    }
  });

  it('重建域和钳位设置保持独立，反向计算遵守合法输入范围', () => {
    const original = resolveScale({ kind: 'sqrt', domain: [0, 100], range: [0, 1], params: { clamp: true } });
    const rebuilt = original.rebuild?.({ domain: [0, 400], clamp: false });
    expect(original.map(400)).toBe(1);
    expect(rebuilt?.map(900)).toBe(1.5);
    expect(rebuilt?.invert?.(0.5)).toBe(100);
    expect(rebuilt?.invert?.(-1)).toBeUndefined();
    expect(original.domain).toEqual([0, 100]);
    expect(() => original.rebuild?.({ domain: [-1, 100] })).toThrow(RetikzDataError);
  });

  it('无样本时可省略上下文，已有声明与上下文资源仍参与求值', () => {
    const threshold = resolveScale({ kind: 'threshold', range: [4, 8, 12], params: { breakpoints: [30, 70] } });
    expect([threshold.map(0), threshold.map(30), threshold.map(70)]).toEqual([4, 8, 12]);
    const linear = resolveScale({ kind: 'linear', domain: [0, 100] }, { defaultRange: [0, 1] });
    expect(linear.map(75)).toBe(0.75);
    const quantile = resolveScale({ kind: 'quantile', range: [1, 2] });
    expect(quantile.domain).toEqual([]);
    expect(quantile.thresholds).toBeUndefined();
  });

  it('自定义映射在调用方省略样本时仍收到可用的空数组', () => {
    const registry = resolveScaleRegistry([
      defineScale({
        kind: 'sample-count',
        paramsSchema: strictObject({}),
        isFieldCompatible: () => true,
        resolve: context => ({
          map: () => context.values.length,
          domain: context.values,
          range: [context.values.length],
        }),
      }),
    ]);
    expect(resolveScale({ kind: 'sample-count' }, undefined, registry).map(1)).toBe(0);
    expect(resolveScale({ kind: 'sample-count' }, { values: [1, 1, 2] }, registry).map(1)).toBe(3);
  });

  it('延迟求值与重建后的回调异常保留原始 cause', () => {
    const cause = new Error('deferred failure');
    const fail = (): never => {
      throw cause;
    };
    const resolution: ScaleResolution = {
      map: fail,
      domain: [0, 1],
      range: [0, 1],
      ticks: fail,
      invert: fail,
      rebuild: () => resolution,
    };
    const registry = resolveScaleRegistry([
      defineScale({
        kind: 'deferred',
        paramsSchema: strictObject({}),
        isFieldCompatible: () => true,
        resolve: () => resolution,
      }),
    ]);
    const mapping = resolveScale({ kind: 'deferred' }, { values: [] }, registry);
    const callbacks = [
      () => mapping.map(0),
      () => mapping.ticks?.(),
      () => mapping.invert?.(0),
      () => mapping.rebuild?.({ range: [0, 100] }).map(0),
    ];
    for (const callback of callbacks) {
      try {
        callback();
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(RetikzDataError);
        expect(error).toHaveProperty('cause', cause);
      }
    }
  });

  it('映射回调的领域错误保持原对象', () => {
    const cause = new RetikzDataError('domain failure');
    const registry = resolveScaleRegistry([
      defineScale({
        kind: 'domain-error',
        paramsSchema: strictObject({}),
        isFieldCompatible: () => true,
        resolve: () => ({
          domain: [],
          range: [],
          map: () => {
            throw cause;
          },
        }),
      }),
    ]);
    const mapping = resolveScale({ kind: 'domain-error' }, { values: [] }, registry);
    try {
      mapping.map(0);
      expect.unreachable();
    } catch (error) {
      expect(error).toBe(cause);
    }
  });

  it.each([
    ['linear', [0, 10], 5, 50],
    ['log', [1, 100], 10, 50],
    ['pow', [0, 10], 5, 25],
    ['sqrt', [0, 100], 25, 50],
    ['symlog', [-10, 10], 0, 50],
    ['radial', [0, 100], 25, 50],
  ])('%s 保留数学映射和缺值边界', (kind, domain, input, expected) => {
    const mapping = resolveScale({ kind, domain, range: [0, 100] }, { values: [] });
    expect(mapping.map(input)).toBeCloseTo(expected);
    expect(mapping.map(null)).toBeUndefined();
    expect(mapping.map('invalid')).toBeUndefined();
    expect(mapping.invert?.(expected)).toBeCloseTo(input);
  });

  it('time 使用 UTC 刻度并接受 ISO 时间输入', () => {
    const start = Date.UTC(2025, 0, 1);
    const end = Date.UTC(2025, 0, 3);
    const mapping = resolveScale({ kind: 'time', domain: [start, end], range: [0, 100] }, { values: [] });
    expect(mapping.map('2025-01-02T00:00:00Z')).toBe(50);
    expect(mapping.ticks?.(2)).toEqual([start, Date.UTC(2025, 0, 2), end]);
  });

  it('band 返回中心和带宽，point 只声明步长', () => {
    const band = resolveScale({ kind: 'band', domain: ['a', 'b'], range: [0, 100] }, { values: [] });
    const point = resolveScale({ kind: 'point', domain: ['a', 'b'], range: [0, 100] }, { values: [] });
    expect(band.map('a')).toBe(25);
    expect(band.bandwidth).toBe(50);
    expect(band.step).toBe(50);
    expect(point.map('a')).toBe(0);
    expect(point.bandwidth).toBeUndefined();
    expect(point.step).toBe(100);
  });

  it('quantize 的边界与映射使用相同等宽区间', () => {
    const mapping = resolveScale({ kind: 'quantize', domain: [0, 10], range: [1, 2] }, { values: [] });
    expect(mapping.thresholds).toEqual([5]);
    expect(mapping.map(5)).toBe(2);
    expect(mapping.map(-100)).toBe(1);
    expect(mapping.map(100)).toBe(2);
  });

  it('单向与发散插值共享宿主资源但保留各自退化语义', () => {
    const context = { values: [5], interpolators: new Map([['sample', (fraction: number) => String(fraction)]]) };
    const sequential = resolveScale({ kind: 'sequential', params: { scheme: 'sample' } }, context);
    const diverging = resolveScale({ kind: 'diverging', params: { scheme: 'sample' } }, context);
    expect(sequential.map(5)).toBe('0.5');
    expect(diverging.map(5)).toBe('0');
    expect(diverging.map(6)).toBe('1');
  });

  it('显式 scheme 优先于 defaultRange，且未注册 scheme 明确抛错', () => {
    const interpolators = new Map([['custom', (fraction: number) => `interp:${fraction}`]]);
    const withDefaultRange = resolveScale(
      { kind: 'sequential', domain: [0, 10], params: { scheme: 'custom' } },
      { values: [], defaultRange: ['#000', '#fff'], interpolators },
    );
    expect(withDefaultRange.map(5)).toBe('interp:0.5');

    const withExplicitRange = resolveScale(
      { kind: 'sequential', domain: [0, 10], range: ['#000000', '#ffffff'], params: { scheme: 'missing' } },
      { values: [] },
    );
    expect(withExplicitRange.map(0)).toBe('rgb(0, 0, 0)');

    expect(() =>
      resolveScale(
        { kind: 'sequential', domain: [0, 10], params: { scheme: 'missing' } },
        { values: [], defaultRange: ['#000', '#fff'], interpolators },
      ),
    ).toThrow(RetikzDataError);
  });

  it('数学合法域与空样本默认保持明确', () => {
    expect(resolveScale({ kind: 'linear' }, { values: [] }).domain).toEqual([0, 1]);
    expect(resolveScale({ kind: 'log' }, { values: [-1, 0] }).domain).toEqual([1, 10]);
    expect(() => resolveScale({ kind: 'log', domain: [0, 10] }, { values: [] })).toThrow(RetikzDataError);
    expect(() => resolveScale({ kind: 'sqrt', domain: [-1, 10] }, { values: [] })).toThrow(RetikzDataError);
    expect(() => resolveScale({ kind: 'pow', domain: [-1, 10], params: { exponent: 0.5 } }, { values: [] })).toThrow(
      RetikzDataError,
    );
    expect(() =>
      resolveScale({ kind: 'threshold', range: [1, 2, 3], params: { breakpoints: [5, 5] } }, { values: [] }),
    ).toThrow(RetikzDataError);
    expect(() => resolveScale({ kind: 'quantize', range: [1, 2], params: { count: 3 } }, { values: [] })).toThrow(
      RetikzDataError,
    );
  });
  it('线性映射可独立重建范围而不改变原映射', () => {
    const original = resolveScale({ kind: 'linear', domain: [0, 10], range: [0, 100] }, { values: [] });
    const rebuilt = original.rebuild?.({ range: [0, 1] });
    expect(original.map(5)).toBe(50);
    expect(rebuilt?.map(5)).toBe(0.5);
    expect(original.map(5)).toBe(50);
    expect(original.map(null)).toBeUndefined();
  });

  it('阈值映射的数值和字符串输出共享上档包含边界', () => {
    for (const range of [
      [4, 8, 12],
      ['low', 'middle', 'high'],
    ]) {
      const scale = resolveScale({ kind: 'threshold', params: { breakpoints: [30, 70] }, range }, { values: [] });
      expect(scale.map(29)).toBe(range[0]);
      expect(scale.map(30)).toBe(range[1]);
      expect(scale.map(70)).toBe(range[2]);
      expect(scale.thresholds).toEqual([30, 70]);
    }
  });

  it('分位训练保留样本重复值，图例读取实际分位边界', () => {
    const scale = resolveScale({ kind: 'quantile', range: [1, 2] }, { values: [0, 0, 0, 100] });
    expect(scale.thresholds).toEqual([0]);
    expect(scale.map(0)).toBe(2);
  });

  it('空分位样本不伪造数学边界，保留求值的第一档结果', () => {
    const mapping = resolveScale({ kind: 'quantile', range: ['a', 'b', 'c'] }, { values: [] });
    expect(mapping.map(-1)).toBe('a');
    expect(mapping.map(0)).toBe('a');
    expect(mapping.map(1)).toBe('a');
    expect(mapping.thresholds).toBeUndefined();
  });

  it('分类 unknown 策略显式区分缺值与扩展，支持布尔类别', () => {
    const fixed = resolveScale(
      { kind: 'ordinal', domain: [true, false], range: ['yes', 'no'], params: { unknown: 'missing' } },
      { values: [] },
    );
    expect(fixed.map(true)).toBe('yes');
    expect(fixed.map('later')).toBeUndefined();
    const growing = resolveScale(
      { kind: 'ordinal', domain: ['first'], range: [1, 2], params: { unknown: 'extend' } },
      { values: [] },
    );
    expect(growing.map('later')).toBe(2);
    expect(growing.domain).toEqual(['first', 'later']);
  });

  it('颜色线性插值接受单值域并显式钳位', () => {
    const scale = resolveScale(
      {
        kind: 'linear',
        domain: [5, 5],
        range: ['#000000', '#ffffff'],
        params: { interpolation: 'color', clamp: true },
      },
      { values: [] },
    );
    expect(scale.map(5)).toBe('rgb(128, 128, 128)');
    expect(scale.bandwidth).toBeUndefined();
  });

  it('自定义 params 在外部入口解析并进入相同 registry', () => {
    const custom = defineScale({
      kind: 'multiply',
      paramsSchema: strictObject({ factor: number().transform(value => value * 2) }),
      isFieldCompatible: () => true,
      resolve: (_context, params) => ({
        domain: [],
        range: [],
        map: value => (typeof value === 'number' ? value * params.factor : undefined),
      }),
    });
    const registry = resolveScaleRegistry([custom]);
    const operation = parseScaleOperation(JSON.parse('{"kind":"multiply","params":{"factor":3}}'), registry);
    expect(operation.params).toEqual({ factor: 6 });
    const restricted = resolveScaleRegistry([{ ...custom, paramsSchema: strictObject({ factor: number().max(4) }) }]);
    expect(() => resolveScale(operation, {}, restricted)).toThrow(RetikzDataError);
    expect(resolveScale(operation, { values: [] }, registry).map(4)).toBe(24);
    expect(resolveScale({ kind: 'multiply', params: { factor: 3 } }, {}, registry).map(4)).toBe(24);
    expect(() => parseScaleOperation({ kind: 'multiply', params: { factor: 'bad' } }, registry)).toThrow(
      RetikzDataError,
    );
    expect(() => resolveScaleRegistry([custom, custom])).toThrow(RetikzDataError);
    expect(() => resolveScale({ kind: 'absent' }, { values: [] }, registry)).toThrow(RetikzDataError);
  });

  it('第三方解析异常保留 cause', () => {
    const cause = new Error('external failure');
    const custom = defineScale({
      kind: 'broken',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: () => {
        throw cause;
      },
    });
    try {
      resolveScale({ kind: 'broken', params: {} }, { values: [] }, resolveScaleRegistry([custom]));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzDataError);
      expect(error).toHaveProperty('cause', cause);
    }
  });

  it('resolveScale 校验缺失或非法专有参数，并支持 time ISO 域、radial 扩展域与分类 rebuild', () => {
    expect(() => resolveScale({ kind: 'threshold', range: [1, 2] })).toThrow(RetikzDataError);
    expect(() => resolveScale({ kind: 'log', domain: [1, 10], params: { base: -2 } })).toThrow(RetikzDataError);

    const time = resolveScale({
      kind: 'time',
      domain: ['2025-01-01T00:00:00Z', '2025-01-03T00:00:00Z'],
      range: [0, 100],
    });
    expect(time.map('2025-01-02T00:00:00Z')).toBe(50);
    expect(() => time.rebuild?.({ domain: [Number.NaN, 10] })).toThrow(RetikzDataError);
    expect(
      time.rebuild?.({ domain: ['2025-01-01T00:00:00Z', '2025-01-05T00:00:00Z'] }).map('2025-01-03T00:00:00Z'),
    ).toBe(50);

    const inferredRadial = resolveScale({ kind: 'radial', range: [0, 10] }, { values: [-5, 0, 100] });
    expect(inferredRadial.domain).toEqual([0, 100]);
    const paddedRadial = inferredRadial.rebuild?.({ domain: [-12.5, 112.5] });
    expect(paddedRadial?.map(0)).toBeCloseTo(Math.sqrt(10));
    expect(() => inferredRadial.rebuild?.({ domain: [Number.NaN, 100] })).toThrow(RetikzDataError);

    const band = resolveScale({ kind: 'band', domain: ['a', 'b'], range: [0, 100] });
    const rebuiltBand = band.rebuild?.({ domain: ['x', 'y', 'z', 'w'] });
    expect(rebuiltBand?.domain).toEqual(['x', 'y', 'z', 'w']);
    expect(rebuiltBand?.bandwidth).toBe(25);
  });

  it('支持 ordinal 步长索引并拒绝发散非单调域与非法颜色范围', () => {
    const stepped = resolveScale({
      kind: 'ordinal',
      domain: ['a', 'b', 'c'],
      range: [10, 20, 30, 40],
      params: { step: 2, offset: 1 },
    });
    expect([stepped.map('a'), stepped.map('b'), stepped.map('c')]).toEqual([20, 40, 20]);

    expect(() => resolveScale({ kind: 'diverging', domain: [10, 5, 0], range: ['#000', '#888', '#fff'] })).toThrow(
      RetikzDataError,
    );
    expect(() =>
      resolveScale({
        kind: 'linear',
        domain: [0, 1],
        range: ['#000', '#888', '#fff'],
        params: { interpolation: 'color' },
      }),
    ).toThrow(RetikzDataError);
  });

  describe('reverse 方向反转契约', () => {
    it('D-01: parseScaleOperation 校验布尔 reverse 并拒绝非布尔输入', () => {
      expect(parseScaleOperation({ kind: 'linear', reverse: true }).reverse).toBe(true);
      expect(parseScaleOperation({ kind: 'linear', reverse: false }).reverse).toBe(false);
      expect(parseScaleOperation({ kind: 'linear' }).reverse).toBeUndefined();
      expect(() => parseScaleOperation({ kind: 'linear', reverse: 'yes' })).toThrow(RetikzDataError);
      expect(() => parseScaleOperation({ kind: 'linear', reverse: 1 })).toThrow(RetikzDataError);
    });

    it('D-02: operation.reverse 优先于 context.reverse，省略时回落 context.reverse', () => {
      const overridden = resolveScale(
        { kind: 'linear', domain: [0, 10], range: [0, 100], reverse: false },
        { reverse: true },
      );
      expect(overridden.range).toEqual([0, 100]);
      expect(overridden.map(0)).toBe(0);

      const inherited = resolveScale({ kind: 'linear', domain: [0, 10], range: [0, 100] }, { reverse: true });
      expect(inherited.range).toEqual([100, 0]);
      expect(inherited.map(0)).toBe(100);
    });

    it.each([
      ['linear', [0, 10], 2, 80],
      ['log', [1, 100], 10, 50],
      ['pow', [0, 10], 5, 75],
      ['sqrt', [0, 100], 25, 50],
      ['symlog', [-10, 10], -10, 100],
      ['radial', [0, 100], 100, 0],
    ])(
      'D-03: 连续数值比例尺 %s 支持 reverse 并保留 domain / nice / clamp / invert / ticks',
      (kind, domain, input, expected) => {
        const scale = resolveScale({
          kind,
          domain,
          range: [0, 100],
          reverse: true,
          params: { nice: true, clamp: true },
        });
        expect(scale.domain[0]).toBeLessThan(Number(scale.domain[1]));
        expect(scale.range).toEqual([100, 0]);
        expect(scale.map(scale.domain[0])).toBeCloseTo(100);
        expect(scale.map(scale.domain[1])).toBeCloseTo(0);
        expect(scale.map(input)).toBeCloseTo(expected);
        expect(scale.invert?.(expected)).toBeCloseTo(input);
        expect(scale.map(Number(scale.domain[1]) * 2 + 10)).toBeCloseTo(0);
        if (kind !== 'log' && kind !== 'sqrt' && kind !== 'radial') {
          expect(scale.map(Number(scale.domain[0]) - 10)).toBeCloseTo(100);
        }
        expect((scale.ticks?.(5) ?? []).length).toBeGreaterThan(0);
      },
    );

    it('D-04: linear 颜色插值支持 reverse', () => {
      const scale = resolveScale({
        kind: 'linear',
        domain: [0, 10],
        range: ['#000000', '#ffffff'],
        reverse: true,
        params: { interpolation: 'color', clamp: true },
      });
      expect(scale.range).toEqual(['#ffffff', '#000000']);
      expect(scale.map(0)).toBe('rgb(255, 255, 255)');
      expect(scale.map(10)).toBe('rgb(0, 0, 0)');
    });

    it('D-05: time 比例尺支持 reverse 并保留 ticks 与 invert', () => {
      const start = Date.UTC(2025, 0, 1);
      const mid = Date.UTC(2025, 0, 2);
      const end = Date.UTC(2025, 0, 3);
      const scale = resolveScale({ kind: 'time', domain: [start, end], range: [0, 200], reverse: true });
      expect(scale.range).toEqual([200, 0]);
      expect(scale.map(start)).toBe(200);
      expect(scale.map(mid)).toBe(100);
      expect(scale.map(end)).toBe(0);
      expect(scale.invert?.(200)).toBe(start);
      expect(scale.ticks?.(2)).toEqual([start, mid, end]);
    });

    it('D-06: 显式倒序 range 与 reverse 满足异或双翻且不原地修改入参', () => {
      const inputRange = [100, 0];
      const scale = resolveScale({ kind: 'linear', domain: [0, 10], range: inputRange, reverse: true });
      expect(inputRange).toEqual([100, 0]);
      expect(scale.range).toEqual([0, 100]);
      expect(scale.map(0)).toBe(0);
      expect(scale.map(10)).toBe(100);
    });

    it('D-07: band / point 反转镜像排列、保留非负带宽与步长及 D3 规范 align 语义', () => {
      const bandAlign0 = resolveScale({
        kind: 'band',
        domain: ['A', 'B', 'C'],
        range: [0, 300],
        reverse: true,
        params: { paddingInner: 0, paddingOuter: 1, align: 0 },
      });
      const bandAlign1 = resolveScale({
        kind: 'band',
        domain: ['A', 'B', 'C'],
        range: [0, 300],
        reverse: true,
        params: { paddingInner: 0, paddingOuter: 1, align: 1 },
      });
      expect(bandAlign0.domain).toEqual(['A', 'B', 'C']);
      expect(bandAlign0.range).toEqual([300, 0]);
      expect(bandAlign0.bandwidth).toBeGreaterThan(0);
      expect(bandAlign0.step).toBeGreaterThan(0);
      expect(Number(bandAlign0.map('A'))).toBeGreaterThan(Number(bandAlign0.map('B')));
      expect(Number(bandAlign0.map('B'))).toBeGreaterThan(Number(bandAlign0.map('C')));
      // align: 0 贴靠 Math.min(r0, r1)=0 端，align: 1 贴靠 Math.max(r0, r1)=300 端
      expect(Number(bandAlign0.map('C'))).toBeLessThan(Number(bandAlign1.map('C')));
      expect(Number(bandAlign1.map('A'))).toBeGreaterThan(Number(bandAlign0.map('A')));

      const point = resolveScale({
        kind: 'point',
        domain: ['A', 'B', 'C'],
        range: [0, 300],
        reverse: true,
        params: { padding: 0.5, align: 0.5 },
      });
      expect(point.range).toEqual([300, 0]);
      expect(point.bandwidth).toBeUndefined();
      expect(point.step).toBeGreaterThan(0);
      expect(Number(point.map('A'))).toBeGreaterThan(Number(point.map('C')));
    });

    it('D-08: sequential 显式 range 与 scheme 插值器均支持 reverse', () => {
      const rangeInput = ['#000000', '#ffffff'];
      const byRange = resolveScale({ kind: 'sequential', domain: [0, 10], range: rangeInput, reverse: true });
      expect(rangeInput).toEqual(['#000000', '#ffffff']);
      expect(byRange.domain).toEqual([0, 10]);
      expect(byRange.range).toEqual(['#ffffff', '#000000']);
      expect(byRange.map(0)).toBe('rgb(255, 255, 255)');
      expect(byRange.map(10)).toBe('rgb(0, 0, 0)');

      const byScheme = resolveScale(
        { kind: 'sequential', domain: [0, 10], reverse: true, params: { scheme: 'unit' } },
        { interpolators: new Map([['unit', (t: number) => `c(${t.toFixed(2)})`]]) },
      );
      expect(byScheme.map(0)).toBe('c(1.00)');
      expect(byScheme.map(2.5)).toBe('c(0.75)');
      expect(byScheme.map(10)).toBe('c(0.00)');
      expect(byScheme.range).toEqual(['c(1.00)', 'c(0.00)']);
    });

    it('D-09: diverging 非对称中点在 reverse 下保持中点为 0.5 且两端互换', () => {
      const byRange = resolveScale({
        kind: 'diverging',
        domain: [0, 20, 100],
        range: ['#ff0000', '#ffffff', '#0000ff'],
        reverse: true,
      });
      expect(byRange.domain).toEqual([0, 20, 100]);
      expect(byRange.range).toEqual(['#0000ff', '#ffffff', '#ff0000']);
      expect(byRange.map(0)).toBe('rgb(0, 0, 255)');
      expect(byRange.map(20)).toBe('rgb(255, 255, 255)');
      expect(byRange.map(100)).toBe('rgb(255, 0, 0)');

      const byScheme = resolveScale(
        { kind: 'diverging', domain: [0, 20, 100], reverse: true, params: { scheme: 'div' } },
        { interpolators: new Map([['div', (t: number) => `t=${t.toFixed(2)}`]]) },
      );
      expect(byScheme.map(0)).toBe('t=1.00');
      expect(byScheme.map(20)).toBe('t=0.50');
      expect(byScheme.map(100)).toBe('t=0.00');
      expect(byScheme.range).toEqual(['t=1.00', 't=0.50', 't=0.00']);
    });

    it('D-10: quantize / quantile / threshold 分档保持递增阈值并反转输出 range', () => {
      const quantize = resolveScale({
        kind: 'quantize',
        domain: [0, 90],
        range: ['low', 'mid', 'high'],
        reverse: true,
      });
      expect(quantize.thresholds).toEqual([30, 60]);
      expect(quantize.range).toEqual(['high', 'mid', 'low']);
      expect([quantize.map(10), quantize.map(45), quantize.map(80)]).toEqual(['high', 'mid', 'low']);

      const quantile = resolveScale(
        { kind: 'quantile', range: ['q1', 'q2', 'q3'], reverse: true },
        { values: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      );
      expect(quantile.thresholds).toEqual([3 + 2 / 3, 6 + 1 / 3]);
      expect(quantile.range).toEqual(['q3', 'q2', 'q1']);
      expect([quantile.map(1), quantile.map(5), quantile.map(9)]).toEqual(['q3', 'q2', 'q1']);

      const threshold = resolveScale({
        kind: 'threshold',
        range: ['a', 'b', 'c'],
        reverse: true,
        params: { breakpoints: [30, 70] },
      });
      expect(threshold.thresholds).toEqual([30, 70]);
      expect(threshold.range).toEqual(['c', 'b', 'a']);
      expect([threshold.map(10), threshold.map(30), threshold.map(70)]).toEqual(['c', 'b', 'a']);
    });

    it('D-11: ordinal 先按 step/offset 派生索引序列再整体反转，兼容 unknown extend 且不改入参', () => {
      const inputRange = ['r', 'g', 'b'];
      const scale = resolveScale({
        kind: 'ordinal',
        domain: ['A', 'B'],
        range: inputRange,
        reverse: true,
        params: { step: 2, offset: 1, unknown: 'extend' },
      });
      // indexedRange = ['g', 'r', 'b'] -> reversed = ['b', 'r', 'g']
      // (若错误地先反转再索引则会得到 ['g', 'b', 'r'])
      expect(inputRange).toEqual(['r', 'g', 'b']);
      expect(scale.range).toEqual(['b', 'r', 'g']);
      expect([scale.map('A'), scale.map('B'), scale.map('C')]).toEqual(['b', 'r', 'g']);
      expect(scale.domain).toEqual(['A', 'B', 'C']);
    });

    it('D-12: rebuild({ range }) 保持字面范围语义不隐式二次翻转', () => {
      const linear = resolveScale({ kind: 'linear', domain: [0, 10], range: [0, 100], reverse: true });
      const rebuiltLinear = linear.rebuild?.({ range: [0, 1] });
      expect(rebuiltLinear?.range).toEqual([0, 1]);
      expect(rebuiltLinear?.map(0)).toBe(0);
      expect(rebuiltLinear?.map(10)).toBe(1);

      const band = resolveScale({ kind: 'band', domain: ['A', 'B'], range: [0, 100], reverse: true });
      const rebuiltBand = band.rebuild?.({ range: [0, 1] });
      expect(rebuiltBand?.range).toEqual([0, 1]);
      expect(Number(rebuiltBand?.map('A'))).toBeLessThan(Number(rebuiltBand?.map('B')));

      const start = Date.UTC(2025, 0, 1);
      const end = Date.UTC(2025, 0, 3);
      const time = resolveScale({ kind: 'time', domain: [start, end], range: [0, 100], reverse: true });
      const rebuiltTime = time.rebuild?.({ range: [0, 1] });
      expect(rebuiltTime?.range).toEqual([0, 1]);
      expect(rebuiltTime?.map(start)).toBe(0);
    });

    it('D-13: 自定义 ScaleDefinition 通过 ScaleResolveContext 准确接收 reverse 且框架不篡改输出', () => {
      const received: Array<boolean | undefined> = [];
      const custom = defineScale({
        kind: 'echo-reverse',
        paramsSchema: strictObject({}),
        isFieldCompatible: () => true,
        resolve: context => {
          received.push(context.reverse);
          return {
            domain: [0, 1],
            range: context.reverse ? [10, 0] : [0, 10],
            map: value => (typeof value === 'number' ? (context.reverse ? 10 - value : value) : undefined),
          };
        },
      });
      const registry = resolveScaleRegistry([custom]);
      expect(resolveScale({ kind: 'echo-reverse', reverse: true }, {}, registry).map(2)).toBe(8);
      expect(resolveScale({ kind: 'echo-reverse', reverse: false }, {}, registry).map(2)).toBe(2);
      expect(received).toEqual([true, false]);
    });
  });

  describe('sequential / diverging 的 nice 与 clamp 契约', () => {
    it('sequential 支持 nice 向外取整两端，默认关闭且退化域保持不变', () => {
      const interpolators = new Map([['t', (fraction: number) => `t=${fraction}`]]);
      const raw = resolveScale({ kind: 'sequential', domain: [1.3, 98.7], params: { scheme: 't' } }, { interpolators });
      expect(raw.domain).toEqual([1.3, 98.7]);

      const niced = resolveScale(
        { kind: 'sequential', domain: [1.3, 98.7], params: { scheme: 't', nice: true } },
        { interpolators },
      );
      expect(niced.domain).toEqual([0, 100]);
      expect(niced.map(0)).toBe('t=0');
      expect(niced.map(50)).toBe('t=0.5');
      expect(niced.map(100)).toBe('t=1');

      const degenerate = resolveScale(
        { kind: 'sequential', params: { scheme: 't', nice: true } },
        { values: [5], interpolators },
      );
      expect(degenerate.domain).toEqual([5, 5]);
      expect(degenerate.map(5)).toBe('t=0.5');
    });

    it('diverging 支持 nice 保持中点不动并仅对外侧两端取整，退化域保持不变', () => {
      const interpolators = new Map([['t', (fraction: number) => `t=${fraction}`]]);
      const niced = resolveScale(
        { kind: 'diverging', domain: [-7.3, 1.3, 12.4], params: { scheme: 't', nice: true } },
        { interpolators },
      );
      expect(niced.domain).toEqual([-8, 1.3, 14]);
      expect(niced.map(-8)).toBe('t=0');
      expect(niced.map(1.3)).toBe('t=0.5');
      expect(niced.map(14)).toBe('t=1');

      const degenerate = resolveScale(
        { kind: 'diverging', params: { scheme: 't', nice: true } },
        { values: [5], interpolators },
      );
      expect(degenerate.domain).toEqual([5, 5, 5]);
      expect(degenerate.map(5)).toBe('t=0');
      expect(degenerate.map(6)).toBe('t=1');
    });

    it('sequential / diverging 显式 range 遵循 clamp 开关（默认 false 外推，true 钳制两端）', () => {
      const seqUnclamped = resolveScale({ kind: 'sequential', domain: [0, 100], range: ['#444444', '#888888'] });
      expect(seqUnclamped.map(-50)).toBe('rgb(34, 34, 34)');
      expect(seqUnclamped.map(150)).toBe('rgb(170, 170, 170)');

      const seqClamped = resolveScale({
        kind: 'sequential',
        domain: [0, 100],
        range: ['#444444', '#888888'],
        params: { clamp: true },
      });
      expect(seqClamped.map(-50)).toBe('rgb(68, 68, 68)');
      expect(seqClamped.map(150)).toBe('rgb(136, 136, 136)');

      const divUnclamped = resolveScale({
        kind: 'diverging',
        domain: [-10, 0, 10],
        range: ['#444444', '#666666', '#888888'],
      });
      expect(divUnclamped.map(-20)).toBe('rgb(34, 34, 34)');
      expect(divUnclamped.map(20)).toBe('rgb(170, 170, 170)');

      const divClamped = resolveScale({
        kind: 'diverging',
        domain: [-10, 0, 10],
        range: ['#444444', '#666666', '#888888'],
        params: { clamp: true },
      });
      expect(divClamped.map(-20)).toBe('rgb(68, 68, 68)');
      expect(divClamped.map(20)).toBe('rgb(136, 136, 136)');
    });

    it('sequential / diverging 命名插值器遵循 clamp 开关并兼容 reverse', () => {
      const interpolators = new Map([['t', (fraction: number) => `t=${fraction}`]]);

      const seqUnclamped = resolveScale(
        { kind: 'sequential', domain: [0, 100], params: { scheme: 't' } },
        { interpolators },
      );
      expect(seqUnclamped.map(-50)).toBe('t=-0.5');
      expect(seqUnclamped.map(150)).toBe('t=1.5');

      const seqClamped = resolveScale(
        { kind: 'sequential', domain: [0, 100], reverse: true, params: { scheme: 't', clamp: true } },
        { interpolators },
      );
      expect(seqClamped.map(-50)).toBe('t=1');
      expect(seqClamped.map(150)).toBe('t=0');

      const divUnclamped = resolveScale(
        { kind: 'diverging', domain: [-10, 0, 20], params: { scheme: 't' } },
        { interpolators },
      );
      expect(divUnclamped.map(-20)).toBe('t=-0.5');
      expect(divUnclamped.map(40)).toBe('t=1.5');

      const divClamped = resolveScale(
        { kind: 'diverging', domain: [-10, 0, 20], reverse: true, params: { scheme: 't', clamp: true } },
        { interpolators },
      );
      expect(divClamped.map(-20)).toBe('t=1');
      expect(divClamped.map(40)).toBe('t=0');
    });
  });

  describe('内置比例尺数学族集合与类型守卫', () => {
    it('四组数学族集合均冻结、两两互斥，并集严格覆盖全部 BuiltinDataScale', () => {
      const families = [
        BUILTIN_CONTINUOUS_DATA_SCALES,
        BUILTIN_CATEGORICAL_DATA_SCALES,
        BUILTIN_BINNED_DATA_SCALES,
        BUILTIN_GRADIENT_DATA_SCALES,
      ] as const;

      for (const family of families) {
        expect(Object.isFrozen(family)).toBe(true);
      }

      const flattened = families.flat();
      expect(new Set(flattened).size).toBe(flattened.length);
      expect([...flattened].sort()).toEqual(Object.values(BuiltinDataScale).sort());
    });

    it('各类型守卫精确识别所属数学族并拒绝其他族与自定义标识', () => {
      for (const kind of Object.values(BuiltinDataScale)) {
        expect(isBuiltinDataScale(kind)).toBe(true);
      }
      expect(isBuiltinDataScale('custom.scale')).toBe(false);

      const checks = [
        [BUILTIN_CONTINUOUS_DATA_SCALES, isBuiltinContinuousDataScale],
        [BUILTIN_CATEGORICAL_DATA_SCALES, isBuiltinCategoricalDataScale],
        [BUILTIN_BINNED_DATA_SCALES, isBuiltinBinnedDataScale],
        [BUILTIN_GRADIENT_DATA_SCALES, isBuiltinGradientDataScale],
      ] as const;

      for (const [members, guard] of checks) {
        const memberSet = new Set<string>(members);
        for (const kind of Object.values(BuiltinDataScale)) {
          expect(guard(kind)).toBe(memberSet.has(kind));
        }
        expect(guard('custom.scale')).toBe(false);
      }
    });
  });
});
