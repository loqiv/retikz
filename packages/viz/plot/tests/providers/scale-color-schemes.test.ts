import { describe, expect, it } from 'vitest';

import { builtinColorSchemeInterpolator, createColorSchemeResolver } from '../../src/providers';

describe('color-schemes 解析器', () => {
  it('自定义配色方案按请求隔离且不污染内置表', () => {
    const first = createColorSchemeResolver({ custom: () => '#111111' });
    const second = createColorSchemeResolver({ custom: () => '#222222' });

    expect(first('custom')(0.5)).toBe('#111111');
    expect(second('custom')(0.5)).toBe('#222222');
    expect(() => builtinColorSchemeInterpolator('custom')).toThrow(/unknown color scheme/);
  });
});
