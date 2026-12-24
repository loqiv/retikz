import { describe, expect, it } from 'vitest';

import { requireBuiltinColorSchemeInterpolator, createColorSchemeResolver } from '../../src/providers';
import { formatHexColor } from '../../src/providers/scale/_shared/color-schemes';

describe('color-schemes 解析器', () => {
  it('自定义配色方案按请求隔离且不污染内置表', () => {
    const first = createColorSchemeResolver({ custom: () => '#111111' });
    const second = createColorSchemeResolver({ custom: () => '#222222' });

    expect(first('custom')(0.5)).toBe('#111111');
    expect(second('custom')(0.5)).toBe('#222222');
    expect(() => requireBuiltinColorSchemeInterpolator('custom')).toThrow(/unknown color scheme/);
  });

  it('formatHexColor 转换不透明 rgb 并保留半透明 rgba alpha', () => {
    expect(formatHexColor('rgba(255, 0, 0, 0.5)')).toBe('rgba(255, 0, 0, 0.5)');
    expect(formatHexColor('rgb(255, 0, 0)')).toBe('#ff0000');
  });
});
