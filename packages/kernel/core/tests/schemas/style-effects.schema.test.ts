import { describe, expect, it } from 'vitest';

import { DropShadowSchema, GraphicEffectsSchema } from '../../src/schemas';

describe('阴影的预设与显式偏移选择', () => {
  it('允许仅由有效预设提供阴影参数，并拒绝对象形态使用 none 或裸预设', () => {
    expect(DropShadowSchema.safeParse({ preset: '$shadow.md' }).success).toBe(true);
    expect(DropShadowSchema.safeParse({ preset: 'md' }).success).toBe(false);
    expect(DropShadowSchema.safeParse({ preset: 'none' }).success).toBe(false);
    expect(DropShadowSchema.safeParse({ preset: 'none', offsetX: 1, offsetY: 2 }).success).toBe(false);
    expect(GraphicEffectsSchema.safeParse({ shadow: 'none' }).success).toBe(true);
    expect(GraphicEffectsSchema.safeParse({ shadow: '$shadow.md' }).success).toBe(true);
    expect(GraphicEffectsSchema.safeParse({ shadow: 'md' }).success).toBe(false);
  });

  it('没有预设时允许显式双轴偏移，包括零值', () => {
    expect(DropShadowSchema.safeParse({ offsetX: 0, offsetY: 0 }).success).toBe(true);
  });

  it('仅提供颜色不能代替预设或双轴偏移', () => {
    const res = DropShadowSchema.safeParse({ color: 'red' });

    expect(res.success).toBe(false);
  });

  it('没有预设时不能只提供一个轴向偏移', () => {
    expect(DropShadowSchema.safeParse({ offsetX: 1 }).success).toBe(false);
  });
});
