import type { IRNode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { createSurface, SurfaceSchema } from '../../src/presentation';
import { resolveSurface } from '../../src/presentation/surface/resolve';
import { fullScopeProps } from '../helpers/scope-props';

const node: IRNode = {
  type: 'node',
  position: [0, 0],
  layout: { minimumSize: { width: 20, height: 10 } },
};

const surface = (overrides: Record<string, unknown> = {}) => ({
  namespace: 'standard' as const,
  type: 'surface' as const,
  child: node,
  ...overrides,
});

describe('SurfaceSchema 与 resolveSurface 契约', () => {
  it('保持工厂稀疏，不凭空构造 background/border，并在解析期展开内边距简写', () => {
    const sparse = createSurface({ child: node, padding: 3 });
    expect(sparse).toEqual(surface({ padding: 3 }));

    const parsed = SurfaceSchema.parse(surface());
    const resolved = resolveSurface(parsed);
    expect(resolved).toEqual({
      namespace: 'standard',
      type: 'surface',
      position: [0, 0],
      child: node,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      overflow: 'visible',
      cornerRadius: 0,
    });
    expect(resolved).not.toHaveProperty('background');
    expect(resolved).not.toHaveProperty('border');

    expect(
      resolveSurface(SurfaceSchema.parse(surface({ padding: { default: 2, x: 4, y: 6, left: 8, top: 10 } }))).padding,
    ).toEqual({
      top: 10,
      right: 4,
      bottom: 6,
      left: 8,
    });
  });

  it('往返保留内边距简写、任意 Tier-2 子项以及完整 Scope 与封闭外观属性', () => {
    const shorthand = SurfaceSchema.parse(surface({ padding: { x: 4, top: 6 } }));
    expect(SurfaceSchema.parse(JSON.parse(JSON.stringify(shorthand)))).toEqual(shorthand);

    const tier2 = SurfaceSchema.parse(
      surface({ child: { namespace: 'third', type: 'card', id: 'card-a', data: { value: 3 } } }),
    );
    expect(SurfaceSchema.parse(JSON.parse(JSON.stringify(tier2)))).toEqual(tier2);

    const styled = SurfaceSchema.parse(
      surface({
        ...fullScopeProps,
        background: { fill: '#f8fafc', opacity: { fill: 0.75 } },
        border: { stroke: '#0f172a', strokeWidth: 2, opacity: { stroke: 0.5 } },
        cornerRadius: 8,
        overflow: 'clip',
      }),
    );
    expect(styled).toMatchObject({
      ...fullScopeProps,
      background: { fill: '#f8fafc', opacity: { fill: 0.75 } },
      border: { stroke: '#0f172a', strokeWidth: 2, opacity: { stroke: 0.5 } },
      cornerRadius: 8,
      overflow: 'clip',
    });

    // background 缺少 fill、border 携带 zIndex 均不符合封闭外观契约
    expect(SurfaceSchema.safeParse(surface({ background: { opacity: { fill: 0.5 } } })).success).toBe(false);
    expect(SurfaceSchema.safeParse(surface({ border: { stroke: '#000', zIndex: 1 } })).success).toBe(false);
  });
});
