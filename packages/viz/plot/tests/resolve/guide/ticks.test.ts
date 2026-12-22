import { describe, expect, it } from 'vitest';

import type { PositionScale } from '../../../src/contract';
import { resolveGuideTicks, sampleVisibleGuideTicks } from '../../../src/resolve/guide';

const scaleOf = (
  tickKind: PositionScale['tickKind'],
  domain: ReadonlyArray<string | number>,
  ticks: Array<string | number>,
): PositionScale => ({
  coordinate: value => (typeof value === 'number' ? value : domain.indexOf(value as string) * 10),
  domain: () => domain,
  bandwidth: 0,
  step: 0,
  ticks: count => {
    const values = count === undefined ? ticks : ticks.slice(0, count);
    return { values, labels: values.map(String) };
  },
  tickKind,
  range: () => [0, 100],
  setRange: () => {},
});

describe('resolveGuideTicks 间隔和密度', () => {
  it('保留微小数值刻度及其标签', () => {
    const ticks = resolveGuideTicks(scaleOf('continuous', [0, 4e-13], []), {
      interval: { kind: 'continuous', step: 1e-13 },
    });
    expect(ticks.values).toEqual([0, 1e-13, 2e-13, 3e-13, 4e-13]);
    expect(new Set(ticks.labels).size).toBe(5);
  });
  it('数字间隔生成固定步长刻度', () => {
    const scale = scaleOf('continuous', [0, 50], [0, 25, 50]);
    const ticks = resolveGuideTicks(scale, { interval: { kind: 'continuous', step: 10 } });

    expect(ticks.values).toEqual([0, 10, 20, 30, 40, 50]);
    expect(ticks.labels).toEqual(['0', '10', '20', '30', '40', '50']);
  });

  it('时间间隔生成 utc 单位刻度', () => {
    const start = Date.UTC(2026, 0, 1);
    const end = Date.UTC(2026, 3, 1);
    const scale = scaleOf('temporal', [start, end], [start, end]);
    const ticks = resolveGuideTicks(
      scale,
      { interval: { kind: 'temporal', unit: 'month', step: 1 } },
      { format: '%Y-%m' },
    );

    expect(ticks.values).toEqual([
      Date.UTC(2026, 0, 1),
      Date.UTC(2026, 1, 1),
      Date.UTC(2026, 2, 1),
      Date.UTC(2026, 3, 1),
    ]);
    expect(ticks.labels).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
  });

  it('类别间隔从定义域类别中采样', () => {
    const scale = scaleOf('categorical', ['A', 'B', 'C', 'D', 'E'], ['A', 'B', 'C', 'D', 'E']);
    const ticks = resolveGuideTicks(scale, { interval: { kind: 'categorical', step: 2, offset: 1 } });

    expect(ticks.values).toEqual(['B', 'D']);
    expect(ticks.labels).toEqual(['B', 'D']);
  });

  it('刻度源优先级优先于值，然后是间隔，然后是计数', () => {
    const scale = scaleOf('continuous', [0, 100], [0, 50, 100]);

    expect(
      resolveGuideTicks(scale, { values: [7, 9], interval: { kind: 'continuous', step: 10 }, count: 1 }).values,
    ).toEqual([7, 9]);
    expect(resolveGuideTicks(scale, { interval: { kind: 'continuous', step: 25 }, count: 1 }).values).toEqual([
      0, 25, 50, 75, 100,
    ]);
  });

  it('按密度的最大数量和最小间距采样可见刻度', () => {
    const ticks = { values: [0, 5, 10, 15, 20, 25], labels: ['0', '5', '10', '15', '20', '25'] };

    expect(sampleVisibleGuideTicks(ticks, { density: { kind: 'sample', maxCount: 3 } }, Number).values).toHaveLength(3);
    expect(sampleVisibleGuideTicks(ticks, { density: { kind: 'sample', minGap: 12 } }, Number).values).toEqual([
      0, 15, 25,
    ]);
  });

  it('间隔 kind 不匹配时明确报错', () => {
    const scale = scaleOf('continuous', [0, 10], [0, 10]);

    expect(() => resolveGuideTicks(scale, { interval: { kind: 'temporal', unit: 'day' } })).toThrow(
      /temporal guide tick interval/,
    );
  });

  it('间隔生成具有候选数量上限', () => {
    const scale = scaleOf('continuous', [0, 20_000], [0, 20_000]);

    expect(() => resolveGuideTicks(scale, { interval: { kind: 'continuous', step: 1 } })).toThrow(/candidate ticks/);
  });

  it('类别区间生成有候选限制', () => {
    const domain = Array.from({ length: 10_001 }, (_unused, index) => `c${index}`);
    const scale = scaleOf('categorical', domain, domain);

    expect(() => resolveGuideTicks(scale, { interval: { kind: 'categorical', step: 1 } })).toThrow(/candidate ticks/);
  });
});
