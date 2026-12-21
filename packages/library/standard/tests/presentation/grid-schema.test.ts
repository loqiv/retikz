import { describe, expect, it } from 'vitest';

import { createGrid, GridSchema, lowerGrid } from '../../src/presentation';
import { resolveGrid } from '../../src/presentation/grid/resolve';
import { fullScopeProps } from '../helpers/scope-props';

const base = (overrides: Record<string, unknown> = {}) => ({
  namespace: 'standard' as const,
  type: 'grid' as const,
  bounds: { start: [0, 0], end: [120, 80] },
  ...overrides,
});

describe('GridSchema 与 resolveGrid 契约', () => {
  it('保持工厂与持久化源稀疏，并在解析与下沉阶段执行默认相关的格点上限检查', () => {
    const source = createGrid({ bounds: { start: [0, 0], end: [120, 80] }, line: { major: { every: 2 } }, border: {} });

    expect(resolveGrid(GridSchema.parse(JSON.parse(JSON.stringify(source))))).toEqual({
      ...resolveGrid(source),
      position: [0, 0],
    });
    expect(source.line).toEqual({ major: { every: 2 } });
    expect(resolveGrid(source)).toMatchObject({
      line: { vertical: { spacing: 10, origin: 0, includeBoundary: false, major: { offset: 0 } } },
      border: { padding: 0, order: 'front', extendLines: false },
    });

    const excessive = GridSchema.parse(base({ line: { spacing: 0.000001 } }));
    expect(() => lowerGrid(excessive)).toThrow(/exceeds/);
    expect(() =>
      lowerGrid(createGrid({ bounds: { start: [0, 0], end: [120, 80] }, line: { spacing: 0.000001 } })),
    ).toThrow(/exceeds/);
  });

  it('复用完整 Core Scope 属性并原样保留递归极坐标中心输入', () => {
    const parsed = GridSchema.parse({
      namespace: 'standard',
      type: 'grid',
      ...fullScopeProps,
      bounds: {
        position: { origin: { origin: [10, 5], angle: 90, radius: 10 }, angle: 0, radius: 20 },
        width: 80,
        height: 40,
      },
    });

    expect(parsed).toMatchObject(fullScopeProps);
    expect(parsed.bounds).toEqual({
      position: { origin: { origin: [10, 5], angle: 90, radius: 10 }, angle: 0, radius: 20 },
      width: 80,
      height: 40,
    });
  });

  it('接受反向/相等笛卡尔角点、零尺寸中心边界与禁用网格线，拒绝极坐标角点', () => {
    expect(GridSchema.safeParse(base({ bounds: { start: [20, 10], end: [0, 0] } })).success).toBe(true);
    expect(GridSchema.safeParse(base({ bounds: { position: [10, 5], width: 0, height: 10 } })).success).toBe(true);
    expect(GridSchema.safeParse(base({ line: false, border: { padding: 4 } })).success).toBe(true);
    expect(
      GridSchema.safeParse(base({ bounds: { start: { origin: [0, 0], angle: 0, radius: 10 }, end: [10, 10] } }))
        .success,
    ).toBe(false);
  });

  it('显式 origin 时在 Schema 阶段拒绝超限格点，并定位共享或分方向路径', () => {
    const corner = GridSchema.safeParse(
      base({ bounds: { start: [0, 0], end: [1, 1] }, line: { spacing: 0.000001, origin: 0 } }),
    );
    const center = GridSchema.safeParse(
      base({ bounds: { position: [0, 0], width: 1, height: 1 }, line: { spacing: 0.000001, origin: 0 } }),
    );
    const directional = GridSchema.safeParse(
      base({
        line: { vertical: { spacing: 0.000001, origin: 0 }, horizontal: { spacing: 10 } },
      }),
    );

    expect(corner.success).toBe(false);
    expect(center.success).toBe(false);
    expect(directional.success).toBe(false);
    if (!corner.success) expect(corner.error.issues[0]?.path).toEqual(['line', 'spacing']);
    if (!center.success) expect(center.error.issues[0]?.path).toEqual(['line', 'spacing']);
    if (!directional.success) expect(directional.error.issues[0]?.path).toEqual(['line', 'vertical', 'spacing']);
  });
});
