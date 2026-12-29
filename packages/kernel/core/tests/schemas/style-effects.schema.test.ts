import { describe, expect, it } from 'vitest';

import { DropShadowSchema, GraphicEffectsSchema } from '../../src/schemas';

describe('阴影的 Token 与显式偏移选择', () => {
  it('允许关键字 none / $shadow.*，拒绝对象形态使用 preset 或裸预设', () => {
    expect(DropShadowSchema.safeParse({ preset: '$shadow.md' }).success).toBe(false);
    expect(DropShadowSchema.safeParse({ preset: 'md' }).success).toBe(false);
    expect(DropShadowSchema.safeParse({ preset: 'none' }).success).toBe(false);
    expect(DropShadowSchema.safeParse({ preset: '$shadow.md', offsetX: 1, offsetY: 2 }).success).toBe(false);
    expect(GraphicEffectsSchema.safeParse({ shadow: 'none' }).success).toBe(true);
    expect(GraphicEffectsSchema.safeParse({ shadow: '$shadow.md' }).success).toBe(true);
    expect(GraphicEffectsSchema.safeParse({ shadow: 'md' }).success).toBe(false);
    expect(GraphicEffectsSchema.safeParse({ shadow: { preset: '$shadow.md' } }).success).toBe(false);
  });

  it('允许显式双轴偏移，包括零值', () => {
    expect(DropShadowSchema.safeParse({ offsetX: 0, offsetY: 0 }).success).toBe(true);
  });

  it('仅提供颜色不能代替双轴偏移', () => {
    const res = DropShadowSchema.safeParse({ color: 'red' });

    expect(res.success).toBe(false);
  });

  it('不能只提供一个轴向偏移', () => {
    expect(DropShadowSchema.safeParse({ offsetX: 1 }).success).toBe(false);
  });
});
