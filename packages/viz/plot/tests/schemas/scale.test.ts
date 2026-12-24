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

  it('mark domainPadding 拒绝重复的 mark 引用', () => {
    expect(
      ScaleSchema.safeParse({ type: 'linear', name: 'x', domainPadding: { kind: 'mark', marks: ['dots', 'dots'] } })
        .success,
    ).toBe(false);
  });
});
