import { describe, expect, it } from 'vitest';

import { PlotAxisDefaultsSchema, PlotAxisRuleSchema, PlotThemeResolutionSchema } from '../../src/schemas';

describe('PlotAxisDefaultsSchema 视觉与语义边界', () => {
  it('接受轴视觉默认配置并拒绝仅属于引导语义的结构字段', () => {
    expect(
      PlotAxisDefaultsSchema.safeParse({
        ticks: { mark: { kind: 'shape', shape: 'circle', size: 4 } },
        tickLabels: { orientation: 'vertical', layout: { avoid: [{ kind: 'hide', strategy: 'greedy' }] } },
        title: { orientation: 'horizontal' },
        grid: { stroke: '#ddd', lineCap: 'round', includeDomain: true },
      }).success,
    ).toBe(true);

    for (const invalid of [
      { line: { arrow: { positive: true } } },
      { ticks: { mark: { kind: 'circle', size: 4 } } },
      { ticks: { mark: { kind: 'custom', shape: 'circle', size: 4 } } },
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

describe('PlotAxisRuleSchema 与 PlotThemeResolutionSchema 自定义校验契约', () => {
  it('PlotAxisRuleSchema 支持单维、多维和开放维度，拒绝重复维度与空视觉规则', () => {
    for (const dimension of ['x', ['x', 'y'], 'radius']) {
      expect(
        PlotAxisRuleSchema.safeParse({ select: { dimension }, axis: { grid: { includeDomain: true } } }).success,
      ).toBe(true);
    }

    for (const rule of [
      { select: { dimension: ['x', 'x'] }, axis: { line: false } },
      { select: { dimension: 'x' }, axis: {} },
    ]) {
      expect(PlotAxisRuleSchema.safeParse(rule).success).toBe(false);
    }
  });

  it('PlotThemeResolutionSchema 要求首层为 neutral 且规则 sourcePath 指向已有层', () => {
    const valid = {
      mode: 'light',
      defaults: {
        palette: {
          categorical: ['#111111'],
          sequential: 'viridis',
          diverging: 'rdbu',
          shape: ['circle'],
        },
      },
      layers: [{ kind: 'neutral', path: '$default/light', defaults: {} }],
      rules: [
        {
          kind: 'neutral',
          sourcePath: '$default/light',
          path: '$default/light/plotRules/0',
          rule: { select: { dimension: 'x' }, axis: { line: false } },
        },
      ],
    };

    expect(PlotThemeResolutionSchema.safeParse(valid).success).toBe(true);
    expect(
      PlotThemeResolutionSchema.safeParse({
        ...valid,
        defaults: {},
      }).success,
    ).toBe(false);
    expect(
      PlotThemeResolutionSchema.safeParse({
        ...valid,
        layers: [],
      }).success,
    ).toBe(false);
    expect(
      PlotThemeResolutionSchema.safeParse({
        ...valid,
        layers: [{ kind: 'source', path: '$spec', defaults: {} }],
      }).success,
    ).toBe(false);
    expect(
      PlotThemeResolutionSchema.safeParse({
        ...valid,
        rules: [{ ...valid.rules[0], sourcePath: '$style/missing/light' }],
      }).success,
    ).toBe(false);
  });
});
