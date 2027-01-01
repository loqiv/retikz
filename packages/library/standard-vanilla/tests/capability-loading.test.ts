import { axes, grid, legend, surface } from '@retikz/standard-vanilla/presentation';
import { createGrid, gridDefinition, LegendContentKind } from '@retikz/standard/presentation';
import { compileToScene, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { describe, expect, it, vi } from 'vitest';

const ribbonLoaded = vi.hoisted(() => vi.fn());

vi.mock(import('@retikz/standard/ribbon'), importOriginal => {
  ribbonLoaded();
  return importOriginal();
});

const input = scene({
  children: [
    grid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } }),
    axes({ x: { extent: 20 }, y: { extent: 20 } }),
    surface({ child: { type: 'node', position: [0, 0], text: 'Surface' } }),
    legend({
      content: {
        kind: LegendContentKind.Items,
        items: [{ key: 'node', sample: { type: 'node', position: [0, 0], text: 'N' } }],
      },
    }),
  ],
});

describe('Standard Vanilla 定义加载', () => {
  it('按需从独立子入口加载流带，仅向使用它的场景提供定义', async () => {
    const before = normalizeScene(input).contributions;
    const root = await import('@retikz/standard-vanilla');
    expect(root).not.toHaveProperty('ribbon');
    expect(root).not.toHaveProperty('ribbonInputEmbedAdapter');

    expect(ribbonLoaded).not.toHaveBeenCalled();
    const family = await import('@retikz/standard-vanilla/ribbon');
    expect(ribbonLoaded).toHaveBeenCalled();
    expect(family).not.toHaveProperty('STANDARD_RIBBON_EMBED_KIND');
    const { ribbon, ribbonInputEmbedAdapter } = family;
    const { ribbonProvider } = await import('@retikz/standard/ribbon');
    const band = ribbon({
      start: [0, 0],
      end: [100, 0],
      width: 12,
    });
    expect(band).not.toHaveProperty('id');
    expect(band.adapter).toBe(ribbonInputEmbedAdapter);
    expect(band.adapter.kind).toBe('standard.ribbon');
    expect(normalizeScene(scene([band])).contributions).toEqual([
      { roots: [ribbonProvider.key], providers: [ribbonProvider] },
    ]);
    expect(normalizeScene(input).contributions).toEqual(before);
  });

  it('无需注册即可归一化各工厂构造的嵌入项', () => {
    const normalized = normalizeScene(input);

    expect(normalized.contributions).toHaveLength(4);
    expect(normalized.ir.children.map(child => child.type)).toEqual(['grid', 'axes', 'surface', 'legend']);
  });

  it('使用显式定义编译直接 Standard IR，没有适配器', () => {
    const ir = {
      type: 'scene' as const,
      version: 1 as const,
      children: [createGrid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } })],
    };

    expect(() => renderToSvg(compileToScene(ir, { compile: { composites: [gridDefinition] } }).scene)).not.toThrow();
  });

  it('对相同显式定义对象进行去重，并拒绝同一键上的不同对象', () => {
    expect(() =>
      renderToSvg(
        compileToScene(
          scene({ children: [grid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } })] }),
          { compile: { composites: [gridDefinition] } },
        ).scene,
      ),
    ).not.toThrow();
    expect(() =>
      renderToSvg(
        compileToScene(
          scene({ children: [grid({ bounds: { start: [0, 0], end: [20, 20] }, line: { spacing: 10 } })] }),
          { compile: { composites: [{ ...gridDefinition }] } },
        ).scene,
      ),
    ).toThrow(/definition conflict.*standard\.grid/i);
  });
});
