import { describe, expect, it } from 'vitest';

import { PlotAxisDefaultsSchema } from '../../src/schemas';

describe('PlotAxisDefaultsSchema 视觉与语义边界', () => {
  it('接受轴视觉默认配置并拒绝仅属于引导语义的结构字段', () => {
    expect(
      PlotAxisDefaultsSchema.safeParse({
        ticks: { mark: { kind: 'circle', size: 4 } },
        tickLabels: { orientation: 'vertical', layout: { hide: { strategy: 'greedy' } } },
        title: { orientation: 'horizontal' },
        grid: { stroke: '#ddd', lineCap: 'round', includeDomain: true },
      }).success,
    ).toBe(true);

    for (const invalid of [
      { line: { arrow: { positive: true } } },
      { ticks: { count: 5 } },
      { ticks: { density: { kind: 'sample', maxCount: 4 } } },
      { tickLabels: { format: '.2f' } },
      { grid: { ticks: { count: 4 } } },
      { grid: { density: { kind: 'sample', maxCount: 4 } } },
      { grid: { minor: { ticks: { values: [1] } } } },
      { grid: { bandPosition: 0.5 } },
      { grid: { applyTo: 'all' } },
      { grid: { select: { view: 'main' } } },
    ]) {
      expect(PlotAxisDefaultsSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
