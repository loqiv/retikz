import { describe, expect, it } from 'vitest';

import type { PositionScale } from '../../src/contract';
import { RetikzPlotError } from '../../src/error';
import { resolvePlotScaleRegistry } from '../../src/providers';
import { sampleAxisVisibleTicks } from '../../src/providers';
import { resolveGuideTicks } from '../../src/resolve/guide';
import { resolvePositionScale } from '../../src/resolve/scale';

const scaleOf = (
  tickKind: PositionScale['tickKind'],
  domain: ReadonlyArray<string | number>,
  ticks: Array<string | number>,
): PositionScale => ({
  map: value => (typeof value === 'number' ? value : domain.indexOf(value as string) * 10),
  domain,
  bandwidth: 0,
  step: 0,
  continuity: tickKind === 'categorical' ? 'discrete' : 'continuous',
  ticks: count => {
    const values = count === undefined ? ticks : ticks.slice(0, count);
    return { values, labels: values.map(String) };
  },
  tickKind,
  range: [0, 100],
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

    expect(sampleAxisVisibleTicks(ticks, { density: { kind: 'sample', maxCount: 3 } }, Number).values).toHaveLength(3);
    expect(sampleAxisVisibleTicks(ticks, { density: { kind: 'sample', minGap: 12 } }, Number).values).toEqual([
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

  it('远程 anchor 的固定时间单位直接定位首个刻度而不误触上限', () => {
    const start = Date.UTC(2025, 0, 1);
    const end = Date.UTC(2025, 0, 7);
    const scale = scaleOf('temporal', [start, end], []);
    const ticks = resolveGuideTicks(scale, {
      interval: { kind: 'temporal', unit: 'day', step: 1, anchor: 0 },
    });

    expect(ticks.values).toHaveLength(7);
    expect(ticks.values[0]).toBe(start);
    expect(ticks.values[6]).toBe(end);
  });

  it('月末 anchor 按月步进时钳位目标月末而非溢出跳月', () => {
    const start = Date.UTC(2024, 0, 31);
    const end = Date.UTC(2024, 3, 30);
    const scale = scaleOf('temporal', [start, end], []);
    const ticks = resolveGuideTicks(
      scale,
      { interval: { kind: 'temporal', unit: 'month', step: 1, anchor: '2024-01-31T00:00:00Z' } },
      { format: '%Y-%m-%d' },
    );

    expect(ticks.labels).toEqual(['2024-01-31', '2024-02-29', '2024-03-31', '2024-04-30']);
  });

  it('公元 0-99 年月度时间刻度不触发 Date.UTC 1900 偏移', () => {
    const start = new Date(0);
    start.setUTCFullYear(50, 0, 1);
    const end = new Date(0);
    end.setUTCFullYear(50, 2, 1);
    const scale = scaleOf('temporal', [start.getTime(), end.getTime()], []);
    const ticks = resolveGuideTicks(scale, {
      interval: { kind: 'temporal', unit: 'month', step: 1, anchor: start.getTime() },
    });

    expect(ticks.values).toHaveLength(3);
    expect(new Date(ticks.values[1] as number).getUTCFullYear()).toBe(50);
    expect(new Date(ticks.values[1] as number).getUTCMonth()).toBe(1);
  });

  it('超大时间步长安全截断，非法 d3 format 包装为 RetikzPlotError', () => {
    const registry = resolvePlotScaleRegistry();
    const timeScale = resolvePositionScale(
      { type: 'time', name: 't', domain: [Date.UTC(2024, 0, 1), Date.UTC(2024, 3, 1)] },
      [],
      [0, 100],
      { registry },
    );
    expect(
      resolveGuideTicks(timeScale, { interval: { kind: 'temporal', unit: 'month', step: 1_000_000_000 } }).values,
    ).toEqual([Date.UTC(2024, 0, 1)]);

    const linearScale = resolvePositionScale({ type: 'linear', name: 'x', domain: [0, 100] }, [], [0, 100], {
      registry,
    });
    expect(() => resolveGuideTicks(linearScale, { values: [0, 50] }, { format: '%invalid-d3-format' })).toThrow(
      RetikzPlotError,
    );
  });
});
