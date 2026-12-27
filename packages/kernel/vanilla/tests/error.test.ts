import { describe, expect, it } from 'vitest';

import { embed, layer, node, parseWay, scene } from '../src';
import { RetikzVanillaError, RetikzVanillaErrorCode } from '../src/error';

describe('RetikzVanillaError', () => {
  it('使用单个消息参数的默认代码', () => {
    const error = new RetikzVanillaError('default failure');

    expect(error.code).toBe(RetikzVanillaErrorCode.Default);
    expect(error.message).toBe('default failure');
  });

  it('接受带有消息的显式代码', () => {
    const error = new RetikzVanillaError(RetikzVanillaErrorCode.Processing, 'explicit failure');

    expect(error.code).toBe(RetikzVanillaErrorCode.Processing);
    expect(error.message).toBe('explicit failure');
  });

  it('附加 causeOptions 不能覆盖显式错误码或消息，且工厂判别与 embed 字段安全隔离', () => {
    const error = new RetikzVanillaError(RetikzVanillaErrorCode.Normalize, 'explicit', {
      ...({ code: RetikzVanillaErrorCode.Default, message: 'spoofed' } as Record<string, unknown>),
    });
    expect(error.code).toBe(RetikzVanillaErrorCode.Normalize);
    expect(error.message).toBe('explicit');

    const builtNode = node({ position: [0, 0], ...({ type: 'scope' } as Record<string, unknown>) });
    expect(builtNode.type).toBe('node');

    const builtScene = scene({ children: [], ...({ type: 'node', version: 1 } as Record<string, unknown>) });
    expect(builtScene.type).toBe('scene');
    expect('version' in builtScene).toBe(false);

    const builtLayer = layer({
      name: 'main',
      scene: { type: 'scene', version: 1, children: [] },
      ...({ type: 'other' } as Record<string, unknown>),
    });
    expect(builtLayer.type).toBe('layer');

    const builtEmbed = embed({
      adapter: {
        kind: 'demo',
        lower: () => ({ node: { type: 'node', position: [0, 0] }, providerDependencies: { roots: [], providers: [] } }),
      },
      props: {},
      ...({ namespace: 'spoofed' } as Record<string, unknown>),
    });
    expect('namespace' in builtEmbed).toBe(false);

    expect(() => parseWay([[0, 0], { horizontalTo: '+10\n,20' }])).toThrow(RetikzVanillaError);
  });
});
