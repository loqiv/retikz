import { describe, expect, it } from 'vitest';

import { ScaleSchema } from '../../src/schemas/scale';

describe('ScaleSchema 位置域填充自定义校验契约', () => {
  it.each([
    ['range number', 0.25],
    ['range object without kind', { lower: 12 }],
    ['explicit range object', { kind: 'range', upper: 8 }],
    ['explicit ratio object', { kind: 'ratio', lower: 0.1, upper: 0.2 }],
  ])('通过解析与稀疏 kind 判别保留 %s', (_name, domainPadding) => {
    const source = { type: 'linear', name: 'x', domainPadding, singleValueSpan: 2 };

    expect(ScaleSchema.parse(source)).toEqual(source);
  });

  it.each([
    ['empty object', {}],
    ['kind-only range object', { kind: 'range' }],
    ['kind-only ratio object', { kind: 'ratio' }],
  ])('拒绝无边界端点的 %s', (_name, domainPadding) => {
    expect(ScaleSchema.safeParse({ type: 'linear', name: 'x', domainPadding }).success).toBe(false);
  });

  it.each([
    ['lower', { kind: 'ratio', lower: 1 }],
    ['upper', { kind: 'ratio', upper: 1 }],
  ])('在 %s 侧定位无效的 ratio 边界', (side, domainPadding) => {
    const result = ScaleSchema.safeParse({ type: 'linear', name: 'x', domainPadding });

    expect(result.success).toBe(false);

    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['domainPadding', side]);
  });

  it('ScaleSchema 闭合声明拒绝未知键（P-019 回归）', () => {
    expect(ScaleSchema.safeParse({ type: 'linear', name: 'x', typo: 1 }).success).toBe(false);
  });

  it('mark domainPadding 拒绝重复的 mark 引用及空 clearance 对象', () => {
    expect(
      ScaleSchema.safeParse({ type: 'linear', name: 'x', domainPadding: { kind: 'mark', marks: ['dots', 'dots'] } })
        .success,
    ).toBe(false);
    expect(
      ScaleSchema.safeParse({
        type: 'linear',
        name: 'x',
        domainPadding: { kind: 'mark', marks: ['dots'], clearance: {} },
      }).success,
    ).toBe(false);
  });

  it('连续、分档与序数比例尺在 Schema 入口拒绝静态非法域、断点和长度组合', () => {
    for (const invalid of [
      { type: 'ordinal', name: 'c', range: [] },
      { type: 'log', name: 'x', domain: [0, 10] },
      { type: 'log', name: 'x', domain: [-1, 10] },
      { type: 'sqrt', name: 'x', domain: [-1, 10] },
      { type: 'radial', name: 'x', domain: [-2, 10] },
      { type: 'pow', name: 'x', exponent: 0.5, domain: [-1, 10] },
      { type: 'sequential', name: 'c', domain: [5, 5] },
      { type: 'diverging', name: 'c', domain: [0, 0, 10] },
      { type: 'diverging', name: 'c', domain: [10, 5, 10] },
      { type: 'diverging', name: 'c', domain: [10, 0, -10] },
      { type: 'quantize', name: 'c', domain: [5, 5] },
      { type: 'quantize', name: 'c', domain: [10, 0] },
      { type: 'quantize', name: 'c', count: 4, range: ['#111', '#222'] },
      { type: 'quantile', name: 'c', count: 4, range: ['#111', '#222'] },
      { type: 'threshold', name: 'c', breakpoints: [20, 10] },
      { type: 'threshold', name: 'c', breakpoints: [10, 10] },
      { type: 'threshold', name: 'c', breakpoints: [10, 20], range: ['#111', '#222'] },
    ]) {
      expect(ScaleSchema.safeParse(invalid).success).toBe(false);
    }

    // 合法整次幂负域、严格递增 diverging 域与合法分档均通过
    expect(ScaleSchema.safeParse({ type: 'pow', name: 'x', exponent: 2, domain: [-5, 5] }).success).toBe(true);
    expect(ScaleSchema.safeParse({ type: 'diverging', name: 'c', domain: [-10, 0, 10] }).success).toBe(true);
    expect(
      ScaleSchema.safeParse({ type: 'threshold', name: 'c', breakpoints: [10, 20], range: ['#1', '#2', '#3'] }).success,
    ).toBe(true);
  });
});
