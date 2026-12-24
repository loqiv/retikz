import { describe, expect, it } from 'vitest';

import { LegendForm } from '../../../src/contract';
import { BUILTIN_CHANNELS, resolveChannelRegistry } from '../../../src/providers';

/**
 * 统一视觉通道注册表声明式契约（1:1 唯一注册、多宿主 deliver 键与 legend 形态）。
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

  it('声明内置视觉通道的图例形态（size / ramp / symbol / 无图例）', () => {
    expect(registry.get('size')?.legend).toBe(LegendForm.Size);
    expect(registry.get('opacity')?.legend).toBe(LegendForm.Ramp);
    expect(registry.get('strokeWidth')?.legend).toBeUndefined();
    expect(registry.get('shape')?.legend).toBe(LegendForm.Symbol);
  });
});
