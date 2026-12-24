import type { IRChild, IRNode, IRScope } from '@retikz/core';
import { coerceTimestamp, defineScale, inferCategoryDomain } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import { RetikzPlotError } from '../../../src';
import { lowerPlotWithDataArtifact } from '../../../src/pipeline/expand/lower';
import { builtinColorSchemeInterpolator, resolvePlotScaleRegistry } from '../../../src/providers';
import { resolveChannelScale, resolvePositionScale as resolvePositionScaleOp } from '../../../src/resolve/scale';
import type { IRPlotScaleOperation } from '../../../src/schemas';
import { PlotSchema, ScaleSchema } from '../../../src/schemas';
import { measureLabel } from '../../helpers/text-measurement';

// 内置 scale registry：position 分派经 registry，测试包一层省去逐处传参
const scaleRegistry = resolvePlotScaleRegistry();

const resolvePositionScale = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  range: readonly [number, number],
) => resolvePositionScaleOp(operation, values, range, { registry: scaleRegistry });

describe('resolveLinearScale（契约 d3 比例尺）', () => {
  // Happy path
  it('像 alpha1 那样的比例尺地图', () => {
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 2] }, [], [0, 480]);

    expect(scale.coordinate(0)).toBe(0);
    expect(scale.coordinate(1)).toBe(240);
    expect(scale.coordinate(2)).toBe(480);
  });

  it('比例从值推断域', () => {
    // domain 缺省时从数据值 extent 推断
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domainPadding: 0 }, [3, 7, 5], [0, 100]);

    expect(scale.coordinate(3)).toBe(0);
    expect(scale.coordinate(7)).toBe(100);
  });

  it.each([
    ['linear', { type: 'linear', name: 'x' }, [3, 5, 7]],
    ['time', { type: 'time', name: 'x' }, ['2024-01-01', '2024-12-31']],
    ['log', { type: 'log', name: 'x' }, [1, 10, 100]],
    ['pow', { type: 'pow', name: 'x' }, [3, 5, 7]],
    ['sqrt', { type: 'sqrt', name: 'x' }, [3, 5, 7]],
    ['symlog', { type: 'symlog', name: 'x' }, [-3, 5, 7]],
    ['radial', { type: 'radial', name: 'x' }, [3, 5, 7]],
  ] satisfies Array<[string, IRPlotScaleOperation, Array<unknown>]>)(
    '%s 推断域默认为零填充',
    (_family, operation, values) => {
      const scale = resolvePositionScale(operation, values, [0, 100]);

      expect(scale.coordinate(values[0])).toBeCloseTo(0, 6);
      expect(scale.coordinate(values.at(-1))).toBeCloseTo(100, 6);
    },
  );

  it('缩放域填充对象目标侧面', () => {
    const scale = resolvePositionScale(
      { type: 'linear', name: 'x', domainPadding: { kind: 'ratio', lower: 0.25 } },
      [10, 20],
      [0, 100],
    );

    expect(scale.domain()).toEqual([7.5, 20]);
  });

  // 边界
  it('缩放单个基准中点', () => {
    // d0=d1：d3 归一化返回 0.5 → range 中点
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [5, 5] }, [], [0, 480]);

    expect(scale.coordinate(5)).toBe(240);
  });

  it('缩放空值范围', () => {
    // 空数据 + 无显式 domain → safeExtent 回退 [0,1]
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domainPadding: 0 }, [], [0, 100]);

    expect(scale.coordinate(0)).toBe(0);
    expect(scale.coordinate(1)).toBe(100);
  });

  it('缩放比例很好的切换', () => {
    // nice 会把 [0,9.7] 扩展到整齐的 [0,10]
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 9.7], nice: true }, [], [0, 100]);

    expect(scale.domain()).toEqual([0, 10]);

    const plain = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 9.7] }, [], [0, 100]);

    expect(plain.domain()).toEqual([0, 9.7]);
  });

  it('刻度钳拨动开关', () => {
    // clamp 现在真生效：域外输入夹到 range 端点
    const clamped = resolvePositionScale(
      { type: 'linear', name: 'direct', domain: [0, 10], range: [0, 100], clamp: true },
      [],
      [0, 1],
    );

    expect(clamped.coordinate(20)).toBe(100);

    const open = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 10], range: [0, 100] }, [], [0, 1]);

    expect(open.coordinate(20)).toBe(200);
  });

  it('遵循显式值域', () => {
    const scale = resolvePositionScale(
      { type: 'linear', name: 'direct', domain: [0, 10], range: [50, 150] },
      [],
      [0, 480],
    );

    expect(scale.coordinate(0)).toBe(50);
    expect(scale.coordinate(10)).toBe(150);
  });
});

describe('resolvePositionScale 域填充单元', () => {
  it.each([
    ['linear', { type: 'linear', name: 'x', domain: [10, 20] }, 10, 20, [0, 100]],
    ['time', { type: 'time', name: 'x', domain: [10_000, 80_000] }, 10_000, 80_000, [0, 100]],
    ['log', { type: 'log', name: 'x', domain: [10, 100] }, 10, 100, [0, 100]],
    ['pow', { type: 'pow', name: 'x', domain: [1, 3], exponent: 2 }, 1, 3, [0, 100]],
    ['sqrt', { type: 'sqrt', name: 'x', domain: [1, 9] }, 1, 9, [0, 100]],
    ['symlog', { type: 'symlog', name: 'x', domain: [-10, 10], constant: 2 }, -10, 10, [0, 100]],
    ['radial', { type: 'radial', name: 'x', domain: [10, 100], range: [2, 102] }, 10, 100, [0, 500]],
  ] satisfies Array<[string, IRPlotScaleOperation, number, number, readonly [number, number]]>)(
    '%s 将源端点放置在精确的范围单位距离处',
    (_family, operation, lowerValue, upperValue, fallbackRange) => {
      const scale = resolvePositionScale(
        { ...operation, domainPadding: { kind: 'range', lower: 10, upper: 20 } },
        [],
        fallbackRange,
      );
      const [rangeStart, rangeEnd] = scale.range();
      const direction = Math.sign(rangeEnd - rangeStart);

      expect(scale.coordinate(lowerValue)).toBeCloseTo(rangeStart + direction * 10, 6);
      expect(scale.coordinate(upperValue)).toBeCloseTo(rangeEnd - direction * 20, 6);
    },
  );

  it('将子单元裸数视为范围距离', () => {
    const scale = resolvePositionScale(
      { type: 'linear', name: 'x', domain: [10, 20], domainPadding: 0.25 },
      [],
      [0, 100],
    );

    expect(scale.coordinate(10)).toBeCloseTo(0.25, 6);
    expect(scale.coordinate(20)).toBeCloseTo(99.75, 6);
  });

  it('保留显式的源域跨度比率', () => {
    const scale = resolvePositionScale(
      { type: 'linear', name: 'x', domain: [10, 20], domainPadding: { kind: 'ratio', lower: 0.25 } },
      [],
      [0, 100],
    );

    expect(scale.domain()).toEqual([7.5, 20]);
  });

  it('值域反转时 lower 与 upper 仍对应定义域端点', () => {
    const scale = resolvePositionScale(
      {
        type: 'linear',
        name: 'x',
        domain: [10, 20],
        domainPadding: { kind: 'range', lower: 10, upper: 20 },
      },
      [],
      [100, 0],
    );

    expect(scale.coordinate(10)).toBeCloseTo(90, 6);
    expect(scale.coordinate(20)).toBeCloseTo(20, 6);
  });

  it('使用显式比例范围而不是坐标回退范围', () => {
    const scale = resolvePositionScale(
      {
        type: 'linear',
        name: 'x',
        domain: [0, 10],
        range: [50, 150],
        domainPadding: { kind: 'range', lower: 10, upper: 20 },
      },
      [],
      [0, 500],
    );

    expect(scale.coordinate(0)).toBeCloseTo(60, 6);
    expect(scale.coordinate(10)).toBeCloseTo(130, 6);
  });

  it('将零填充保留为折叠范围的无操作', () => {
    const scale = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 10], domainPadding: 0 }, [], [5, 5]);

    expect(scale.domain()).toEqual([0, 10]);
  });

  it.each([
    ['collapsed range', [5, 5] as const, { kind: 'range', lower: 1 } as const],
    ['padding equal to range length', [0, 100] as const, { kind: 'range', lower: 40, upper: 60 } as const],
    ['padding above range length', [0, 100] as const, { kind: 'range', lower: 60, upper: 60 } as const],
    ['non-finite range', [0, Number.POSITIVE_INFINITY] as const, { kind: 'range', upper: 1 } as const],
  ])('拒绝 %s 进行正范围填充', (_name, range, domainPadding) => {
    expect(() =>
      resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 10], domainPadding }, [], range),
    ).toThrow(/domainPadding.*range/i);
  });

  it.each([
    ['sqrt', { type: 'sqrt', name: 'x', domain: [0, 9], domainPadding: { kind: 'range', lower: 10 } }],
    ['radial', { type: 'radial', name: 'x', domain: [0, 9], domainPadding: { kind: 'range', lower: 10 } }],
    [
      'non-integer pow',
      { type: 'pow', name: 'x', domain: [0, 9], exponent: 0.5, domainPadding: { kind: 'range', lower: 10 } },
    ],
  ] satisfies Array<[string, IRPlotScaleOperation]>)('当范围填充需要负域时，%s 会失败', (_name, operation) => {
    expect(() => resolvePositionScale(operation, [], [0, 100])).toThrow(/non-negative/i);
  });

  it('反算上界溢出时拒绝留白，不静默使用原端点', () => {
    expect(() =>
      resolvePositionScale(
        { type: 'log', name: 'x', domain: [1, 1e300], domainPadding: { kind: 'range', upper: 50 } },
        [],
        [0, 100],
      ),
    ).toThrow(RetikzPlotError);
  });

  it('在应用范围填充之前扩展单值域', () => {
    const scale = resolvePositionScale(
      {
        type: 'linear',
        name: 'x',
        domain: [5, 5],
        singleValueSpan: 2,
        domainPadding: { kind: 'range', lower: 10, upper: 10 },
      },
      [],
      [0, 100],
    );

    expect(scale.domain()).toEqual([3.75, 6.25]);
  });

  it('反转域的非负比例尺按比例留白时同时钳位上端至 0，线性比例尺仍允许负向扩展', () => {
    const sqrtScale = resolvePositionScale(
      { type: 'sqrt', name: 'y', domain: [10, 0], domainPadding: { kind: 'ratio', upper: 0.1 } },
      [],
      [0, 100],
    );
    expect(sqrtScale.domain()).toEqual([10, 0]);

    const radialScale = resolvePositionScale(
      { type: 'radial', name: 'r', domain: [10, 0], domainPadding: { kind: 'ratio', upper: 0.2 } },
      [],
      [0, 100],
    );
    expect(radialScale.domain()).toEqual([10, 0]);

    const linearScale = resolvePositionScale(
      { type: 'linear', name: 'y', domain: [10, 0], domainPadding: { kind: 'ratio', upper: 0.1 } },
      [],
      [0, 100],
    );
    expect(linearScale.domain()).toEqual([10, -1]);
  });

  it('先在未限幅的原始映射上反算留白，再对最终定义域取整并限幅', () => {
    const scale = resolvePositionScale(
      {
        type: 'linear',
        name: 'x',
        domain: [1.1, 9.1],
        nice: true,
        clamp: true,
        domainPadding: { kind: 'range', lower: 10, upper: 10 },
      },
      [],
      [0, 100],
    );

    expect(scale.domain()).toEqual([0, 11]);
    expect(scale.coordinate(-1)).toBe(0);
    expect(scale.coordinate(12)).toBe(100);
  });
});

describe('scaleTicks（契约）', () => {
  it('刻度计数和标签', () => {
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 10] }, [], [0, 100]);
    const { values, labels } = scale.ticks(5);

    // d3 ticks 取 nice 整数刻度，含端点
    expect(values).toContain(0);
    expect(values).toContain(10);
    expect(labels).toHaveLength(values.length);
    expect(labels[0]).toBe('0');
  });

  it('scaleticks 默认计数', () => {
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [0, 100] }, [], [0, 100]);
    const withDefault = scale.ticks();
    const explicit = scale.ticks(5);

    expect(withDefault.values).toEqual(explicit.values);
  });

  it('刻度线单个基准', () => {
    // 退化 domain：d3 仍给非空刻度（单点），不崩
    const scale = resolvePositionScale({ type: 'linear', name: 'direct', domain: [5, 5] }, [], [0, 100]);
    const { values, labels } = scale.ticks(5);

    expect(values.length).toBeGreaterThan(0);
    expect(labels).toHaveLength(values.length);
  });
});

describe('inferCategoryDomain（契约）', () => {
  it('类别定义域去重并保留顺序', () => {
    expect(inferCategoryDomain(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
  });

  it('类别定义域接受数值', () => {
    expect(inferCategoryDomain([2021, 2022, 2021])).toEqual([2021, 2022]);
  });

  it('类别定义域过滤非标量', () => {
    expect(inferCategoryDomain(['a', null, undefined, {}, 'b'])).toEqual(['a', 'b']);
  });
});

describe('resolvePositionScale 波段/点（契约）', () => {
  it('band 坐标中心按顺序排列', () => {
    const scale = resolvePositionScale({ type: 'band', name: 'x', domain: ['a', 'b', 'c'] }, [], [0, 300]);
    const ca = scale.coordinate('a');
    const cb = scale.coordinate('b');
    const cc = scale.coordinate('c');

    expect(ca).toBeLessThan(cb);
    expect(cb).toBeLessThan(cc);

    // band 中心等距
    expect(cb - ca).toBeCloseTo(cc - cb, 6);
  });

  it('band 带宽为正', () => {
    const scale = resolvePositionScale({ type: 'band', name: 'x', domain: ['a', 'b', 'c'] }, [], [0, 300]);

    expect(scale.bandwidth).toBeGreaterThan(0);
  });

  it('带单品类全系列', () => {
    // paddingInner/Outer 0 + 单类别 → 占满整个 range，中心居中
    const scale = resolvePositionScale(
      { type: 'band', name: 'x', domain: ['only'], paddingInner: 0, paddingOuter: 0 },
      [],
      [0, 300],
    );

    expect(scale.bandwidth).toBeCloseTo(300, 6);
    expect(scale.coordinate('only')).toBeCloseTo(150, 6);
  });

  it('带从值推断域', () => {
    const scale = resolvePositionScale({ type: 'band', name: 'x' }, ['x', 'y', 'x'], [0, 200]);

    expect(scale.ticks().values).toEqual(['x', 'y']);
  });

  it('带跳过非有限类别值', () => {
    const scale = resolvePositionScale(
      { type: 'band', name: 'x' },
      [Number.NaN, Infinity, -Infinity, 1, 'a'],
      [0, 200],
    );

    expect(scale.ticks().values).toEqual([1, 'a']);
  });

  it('带未知类别 nan', () => {
    const scale = resolvePositionScale({ type: 'band', name: 'x', domain: ['a', 'b'] }, [], [0, 300]);

    expect(Number.isNaN(scale.coordinate('zzz'))).toBe(true);
  });

  it('带在中心刻度', () => {
    const scale = resolvePositionScale({ type: 'band', name: 'x', domain: ['a', 'b'] }, [], [0, 300]);
    const { values, labels } = scale.ticks();

    expect(values).toEqual(['a', 'b']);
    expect(labels).toEqual(['a', 'b']);
  });

  it('point 坐标带宽为零', () => {
    const scale = resolvePositionScale({ type: 'point', name: 'x', domain: ['a', 'b'] }, [], [0, 100]);

    expect(scale.bandwidth).toBe(0);
    expect(scale.coordinate('a')).toBeLessThan(scale.coordinate('b'));
  });
});

describe('resolvePositionScale 线性后兼容（契约）', () => {
  it('线性通过位置比例不变', () => {
    const pos = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 2] }, [], [0, 480]);

    expect(pos.coordinate(1)).toBe(240);
    expect(pos.bandwidth).toBe(0);

    expect(pos.ticks(5).values).toContain(2);
  });

  it('linear 跳过非数值', () => {
    // 非数值（含数字字符串）→ NaN，不投影
    const pos = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 10] }, [], [0, 100]);

    expect(Number.isNaN(pos.coordinate('5'))).toBe(true);
    expect(Number.isNaN(pos.coordinate(undefined))).toBe(true);
    expect(pos.coordinate(5)).toBe(50);
  });

  it('来自数字值的线性推断域', () => {
    // 原始值混入非数值，连续 scale 内部过滤后求 extent
    const pos = resolvePositionScale({ type: 'linear', name: 'x', domainPadding: 0 }, [3, 'skip', 7, null], [0, 100]);

    expect(pos.coordinate(3)).toBe(0);
    expect(pos.coordinate(7)).toBe(100);
  });
});

describe('resolveTimeScale / coerceTimestamp（契约，UTC）', () => {
  it('时间戳编号 iso 无效', () => {
    expect(coerceTimestamp(1000)).toBe(1000);
    expect(coerceTimestamp('2024-03-01')).toBe(Date.parse('2024-03-01'));
    expect(coerceTimestamp('not-a-date')).toBeUndefined();
    expect(coerceTimestamp({})).toBeUndefined();
  });

  it('time 坐标映射端点', () => {
    const lo = Date.UTC(2024, 0, 1);
    const hi = Date.UTC(2024, 3, 1);
    const pos = resolvePositionScale({ type: 'time', name: 'x', domain: [lo, hi] }, [], [0, 300]);

    expect(pos.coordinate(lo)).toBeCloseTo(0, 6);
    expect(pos.coordinate(hi)).toBeCloseTo(300, 6);
    expect(pos.bandwidth).toBe(0);
  });

  it('时间解析 iso 值', () => {
    const lo = Date.UTC(2024, 0, 1);
    const hi = Date.UTC(2024, 0, 3);
    const pos = resolvePositionScale({ type: 'time', name: 'x', domain: [lo, hi] }, [], [0, 200]);

    // 2024-01-02（中点）→ 100
    expect(pos.coordinate('2024-01-02T00:00:00Z')).toBeCloseTo(100, 6);
  });

  it('时间刻度月份边界 utc', () => {
    const lo = Date.UTC(2024, 0, 1);
    const hi = Date.UTC(2024, 3, 1);
    const { values, labels } = resolvePositionScale({ type: 'time', name: 'x', domain: [lo, hi] }, [], [0, 300]).ticks(
      3,
    );

    // UTC 确定性：Feb 1 在刻度里（值用 epoch ms）
    expect(values).toContain(Date.UTC(2024, 1, 1));
    expect(labels).toHaveLength(values.length);
    expect(labels.every(label => label.length > 0)).toBe(true);
  });

  it('从值推断的时域', () => {
    const pos = resolvePositionScale(
      { type: 'time', name: 'x', domainPadding: 0 },
      ['2024-01-01', '2024-12-31'],
      [0, 100],
    );

    expect(pos.coordinate('2024-01-01')).toBeCloseTo(0, 6);
    expect(pos.coordinate('2024-12-31')).toBeCloseTo(100, 6);
  });

  it('时间错误字符串 nan', () => {
    const pos = resolvePositionScale({ type: 'time', name: 'x', domain: [0, 1000] }, [], [0, 100]);

    expect(Number.isNaN(pos.coordinate('nope'))).toBe(true);
  });
});

describe('resolveChannelScale 颜色值域校验', () => {
  it.each([
    ['ordinal 非字符串值域', { type: 'ordinal', name: 'col', range: [1, 2] }],
    ['ordinal 空白颜色', { type: 'ordinal', name: 'col', range: ['#fff', '   '] }],
    ['quantize 非字符串值域', { type: 'quantize', name: 'col', range: [0, 1] }],
    ['quantize 空白颜色', { type: 'quantize', name: 'col', range: ['#fff', '   '] }],
    ['threshold 空白颜色', { type: 'threshold', name: 'col', breakpoints: [50], range: ['#fff', '   '] }],
    ['quantile 空白颜色', { type: 'quantile', name: 'col', range: ['#fff', '   '] }],
  ])('拒绝非法颜色值域：%s', (_label, source) => {
    expect(() =>
      resolveChannelScale(
        ScaleSchema.parse(source),
        [0, 1, 2],
        {
          toNumber: value => (typeof value === 'number' ? value : undefined),
          coerceTimestamp,
          resolveColorScheme: builtinColorSchemeInterpolator,
        },
        { registry: scaleRegistry },
        { checkFieldCompatible: false },
      ),
    ).toThrow(/not a color scale/);
  });
});

describe('resolvePositionScale — 留白重算与自定义连续比例尺边界', () => {
  const collectNodes = (child: IRChild): Array<IRNode> =>
    child.type === 'node'
      ? [child as IRNode]
      : child.type === 'scope'
        ? (child as IRScope).children.flatMap(collectNodes)
        : [];

  it('静态 range 留白（含显式 range）随 setRange 重算', () => {
    const ops: Array<IRPlotScaleOperation> = [
      { type: 'linear', name: 'x', domain: [0, 100], domainPadding: { kind: 'range', lower: 10, upper: 10 } },
      {
        type: 'linear',
        name: 'x',
        domain: [0, 100],
        range: [0, 100],
        domainPadding: { kind: 'range', lower: 10, upper: 10 },
      },
    ];
    for (const op of ops) {
      const padded = resolvePositionScale(op, [], [0, 100]);
      padded.setRange([20, 70]);
      expect(padded.coordinate(0)).toBeCloseTo(30, 6);
      expect(padded.coordinate(100)).toBeCloseTo(60, 6);
    }
  });

  it('自定义连续位置比例尺保留显式 range、支持 domainPadding、处理域外反演失败并拒绝非数值 range', () => {
    const customLinearScale = defineScale({
      kind: 'custom-linear',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const rawDomain = (operation.domain as [number, number] | undefined) ?? [0, 10];
        const rawRange = (operation.range as [number, number] | undefined) ?? [0, 100];
        const build = (domain: [number, number], range: [number, number]) => ({
          domain,
          range,
          map: (value: unknown) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return undefined;
            const t = domain[1] === domain[0] ? 0 : (n - domain[0]) / (domain[1] - domain[0]);
            return range[0] + t * (range[1] - range[0]);
          },
          invert: (out: number) => {
            const t = range[1] === range[0] ? 0 : (out - range[0]) / (range[1] - range[0]);
            return domain[0] + t * (domain[1] - domain[0]);
          },
          ticks: () => [domain[0], (domain[0] + domain[1]) / 2, domain[1]],
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? domain,
              (changes.range as [number, number] | undefined) ?? range,
            ),
        });
        return build(rawDomain, rawRange);
      },
    });
    const clampedInvertScale = defineScale({
      kind: 'clamped-invert',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const domain = (operation.domain as [number, number] | undefined) ?? [0, 10];
        const range = (operation.range as [number, number] | undefined) ?? [0, 100];
        const build = (d: [number, number], r: [number, number]) => ({
          domain: d,
          range: r,
          map: (value: unknown) => {
            const n = Number(value);
            return Number.isFinite(n) ? r[0] + ((n - d[0]) / (d[1] - d[0])) * (r[1] - r[0]) : undefined;
          },
          invert: (out: number) => (out < 0 || out > 1 ? undefined : d[0] + out * (d[1] - d[0])),
          rebuild: (changes: { domain?: ReadonlyArray<unknown>; range?: ReadonlyArray<unknown> }) =>
            build(
              (changes.domain as [number, number] | undefined) ?? d,
              (changes.range as [number, number] | undefined) ?? r,
            ),
        });
        return build(domain, range);
      },
    });
    const badRangeScale = defineScale({
      kind: 'bad-range',
      paramsSchema: strictObject({}),
      isFieldCompatible: () => true,
      resolve: operation => {
        const range = (operation.range as ReadonlyArray<string | number> | undefined) ?? ['not-a-number', 'still-bad'];
        const build = (r: ReadonlyArray<string | number>) => ({
          domain: [0, 10],
          range: r,
          map: (v: unknown) => Number(v),
          invert: (out: number) => out * 10,
          rebuild: (changes: { range?: ReadonlyArray<unknown> }) =>
            build((changes.range as ReadonlyArray<string | number> | undefined) ?? r),
        });
        return build(range);
      },
    });
    const positionScalePolicies = {
      'custom-linear': { continuity: 'continuous' as const, allowsBaseline: true },
      'clamped-invert': { continuity: 'continuous' as const, allowsBaseline: true },
      'bad-range': { continuity: 'continuous' as const, allowsBaseline: true },
    };
    const definitions = {
      scales: [customLinearScale, clampedInvertScale, badRangeScale],
      positionScalePolicies,
    };
    const rows = [
      { x: 0, y: 5 },
      { x: 10, y: 5 },
    ];

    const rangeSpec = PlotSchema.parse({
      namespace: 'plot',
      type: 'plot',
      data: { reference: 'd' },
      scales: [
        { type: 'custom-linear', name: 'cx', domain: [0, 10], range: [50, 150] },
        { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
      ],
      coordinate: { type: 'cartesian2D', x: 'cx', y: 'y' },
      marks: [
        {
          type: 'point',
          properties: { autoPadding: false },
          encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
        },
      ],
    });
    const rangeNodes = collectNodes(
      lowerPlotWithDataArtifact(
        rangeSpec,
        { d: rows },
        { layout: { width: 400, height: 200 }, definitions, textMeasurer: measureLabel },
      ).child,
    );
    expect((rangeNodes[0].position as [number, number])[0]).toBeCloseTo(50, 4);
    expect((rangeNodes[1].position as [number, number])[0]).toBeCloseTo(150, 4);

    const padSpecOf = (domainPadding: number) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: 'custom-linear', name: 'cx', domain: [0, 10], domainPadding },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'cx', y: 'y' },
        marks: [
          {
            type: 'point',
            properties: { autoPadding: false },
            encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } },
          },
        ],
      });
    const padNodes = collectNodes(
      lowerPlotWithDataArtifact(
        padSpecOf(20),
        { d: rows },
        { layout: { width: 400, height: 200 }, definitions, textMeasurer: measureLabel },
      ).child,
    );
    const unpadNodes = collectNodes(
      lowerPlotWithDataArtifact(
        padSpecOf(0),
        { d: rows },
        { layout: { width: 400, height: 200 }, definitions, textMeasurer: measureLabel },
      ).child,
    );
    expect((padNodes[0].position as [number, number])[0]).toBeCloseTo(
      (unpadNodes[0].position as [number, number])[0] + 20,
      4,
    );
    expect((padNodes[1].position as [number, number])[0]).toBeCloseTo(
      (unpadNodes[1].position as [number, number])[0] - 20,
      4,
    );

    const ratioSpec = (scaleType: string) =>
      PlotSchema.parse({
        namespace: 'plot',
        type: 'plot',
        data: { reference: 'd' },
        scales: [
          { type: scaleType, name: 'x', domain: [0, 10], domainPadding: { kind: 'ratio', lower: 0.1, upper: 0.1 } },
          { type: 'linear', name: 'y', domain: [0, 10], domainPadding: 0 },
        ],
        coordinate: { type: 'cartesian2D', x: 'x', y: 'y' },
        marks: [{ type: 'point', encodings: { position: { x: { field: 'x' }, y: { field: 'y' } } } }],
      });
    const clampedXs = collectNodes(
      lowerPlotWithDataArtifact(
        ratioSpec('clamped-invert'),
        { d: rows },
        { layout: { width: 200, height: 150 }, definitions, textMeasurer: measureLabel },
      ).child,
    ).map(node => (node.position as [number, number])[0]);
    expect(Math.min(...clampedXs)).toBeGreaterThan(0);
    expect(Math.max(...clampedXs)).toBeLessThan(200);

    expect(() =>
      lowerPlotWithDataArtifact(
        ratioSpec('bad-range'),
        { d: rows },
        { layout: { width: 200, height: 150 }, definitions, textMeasurer: measureLabel },
      ),
    ).toThrow(/numeric range/);
  });
});
