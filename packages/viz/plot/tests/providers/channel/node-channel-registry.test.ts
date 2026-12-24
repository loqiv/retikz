import { describe, expect, it } from 'vitest';

import {
  BUILTIN_CHANNELS,
  OPACITY_MIN,
  PLOT_SHAPE_PALETTE,
  resolveChannelRegistry,
  SIZE_MAX_RADIUS,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
} from '../../../src/providers';

/**
 * 统一视觉通道注册表声明式契约（1:1 唯一注册、多宿主 deliver 键、output 与 legend 形态）。
 */
describe('视觉通道统一注册表', () => {
  const registry = resolveChannelRegistry();

  it('所有内置通道名称全局 1:1 唯一且无重复注册', () => {
    expect(registry.size).toBe(BUILTIN_CHANNELS.length);
    expect(new Set(BUILTIN_CHANNELS.map(def => def.channel)).size).toBe(BUILTIN_CHANNELS.length);
  });

  it('暴露 size / opacity / strokeWidth / shape 四个内置通道并按 deliver 声明宿主', () => {
    expect([...registry.keys()]).toEqual(expect.arrayContaining(['opacity', 'shape', 'size', 'strokeWidth']));

    for (const key of ['size', 'opacity', 'strokeWidth', 'shape'] as const) {
      const def = registry.get(key);
      expect(def?.channel).toBe(key);
      expect(typeof def?.resolve).toBe('function');
      expect(typeof def?.deliver?.node).toBe('function');
    }

    expect(typeof registry.get('opacity')?.deliver?.path).toBe('function');
    expect(typeof registry.get('opacity')?.deliver?.nodeLabel).toBe('function');
    expect(typeof registry.get('opacity')?.deliver?.pathLabel).toBe('function');
    expect(typeof registry.get('strokeWidth')?.deliver?.path).toBe('function');
    expect(registry.get('size')?.deliver?.path).toBeUndefined();
    expect(registry.get('shape')?.deliver?.path).toBeUndefined();
    expect(registry.get('color')?.deliver).toBeUndefined();
  });

  it('size：number 输出 + [MIN, MAX] 半径范围 + size legend', () => {
    const size = registry.get('size');
    expect(size?.output).toEqual({ outputKind: 'number', range: [2, SIZE_MAX_RADIUS] });
    expect(size?.legend).toBe('size');
  });

  it('opacity：number 输出 + [OPACITY_MIN, 1] clamp + ramp legend', () => {
    const opacity = registry.get('opacity');
    expect(opacity?.output).toEqual({ outputKind: 'number', range: [OPACITY_MIN, 1], clamp: true });
    expect(opacity?.legend).toBe('ramp');
  });

  it('strokeWidth：number 输出 + [MIN, MAX] clamp + 无 legend（无 descriptor 不进图例）', () => {
    const strokeWidth = registry.get('strokeWidth');
    expect(strokeWidth?.output).toEqual({
      outputKind: 'number',
      range: [STROKE_WIDTH_MIN, STROKE_WIDTH_MAX],
      clamp: true,
    });
    expect(strokeWidth?.legend).toBeUndefined();
  });

  it('shape：symbol 输出 + glyph palette + symbol legend（复用 ordinal 数学）', () => {
    const shape = registry.get('shape');
    expect(shape?.output).toEqual({ outputKind: 'symbol', palette: [...PLOT_SHAPE_PALETTE] });
    expect(shape?.legend).toBe('symbol');
  });
});
