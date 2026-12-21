import {
  createGridLayout,
  flexLayoutDefinition,
  flexLayoutProvider,
  gridLayoutDefinition,
  gridLayoutProvider,
  GridLayoutSchema,
  LayoutItemKind,
  overlayLayoutDefinition,
  overlayLayoutProvider,
  OverlayLayoutSchema,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
} from '@retikz/layout';
import {
  flexLayout,
  flexLayoutInputEmbedAdapter,
  gridLayout,
  overlayLayout,
  trackLayoutInputEmbedAdapter,
} from '@retikz/layout-vanilla';
import type { InputEmbedContext } from '@retikz/vanilla';
import { compileToScene, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

const nestedGrid = createGridLayout({ columns: [{ kind: 'fixed', value: 10 }] });

describe('Layout Vanilla 系列', () => {
  it('仅将显式能力作为根并发布稳定的精确键提供者', () => {
    const normalized = normalizeScene(
      scene({
        children: [flexLayout({}), gridLayout({ columns: [{ kind: 'fixed', value: 10 }] }), overlayLayout({})],
      }),
    );

    expect(normalized.contributions).toEqual([
      { roots: [flexLayoutProvider.key], providers: [flexLayoutProvider] },
      { roots: [gridLayoutProvider.key], providers: [gridLayoutProvider] },
      { roots: [overlayLayoutProvider.key], providers: [overlayLayoutProvider] },
    ]);
    expect(flexLayoutProvider.makeDefinition([])).toBe(flexLayoutDefinition);
    expect(gridLayoutProvider.makeDefinition([])).toBe(gridLayoutDefinition);
    expect(overlayLayoutProvider.makeDefinition([])).toBe(overlayLayoutDefinition);
  });

  it('构建精确的嵌入规范并规范化系列定义一次', () => {
    const input = scene({
      children: [
        flexLayout({
          gap: { column: 4, row: 8 },
          children: [{ key: 'nested', child: nestedGrid }],
        }),
        gridLayout({
          columns: [{ kind: 'fixed', value: 10 }],
          children: [{ key: 'cell', child: { type: 'node', position: [0, 0] } }],
        }),
        overlayLayout({
          children: [
            { key: 'aligned', child: { type: 'node', position: [0, 0] } },
            {
              key: 'positioned',
              placement: { kind: 'positioned', at: { x: 10, y: 20 }, self: 'top-left' },
              child: { type: 'node', position: [0, 0] },
            },
          ],
        }),
      ],
    });
    const normalized = normalizeScene(input);

    expect(input.children).toMatchObject([
      { adapter: { kind: 'layout.flex' } },
      { adapter: { kind: 'layout.grid' } },
      { adapter: { kind: 'layout.overlay' } },
    ]);
    expect(normalized.ir.children.map(child => child.type)).toEqual(['flex', 'grid', 'overlay']);
    expect(normalized.ir.children[0]).toMatchObject({
      gap: { column: 4, row: 8 },
      children: [{ kind: LayoutItemKind.Flex, key: 'nested' }],
    });
    expect(normalized.ir.children[1]).toMatchObject({
      children: [{ kind: LayoutItemKind.Grid, key: 'cell' }],
    });
    expect(normalized.ir.children[2]).toMatchObject({
      children: [
        { kind: LayoutItemKind.Overlay, key: 'aligned' },
        {
          kind: LayoutItemKind.Overlay,
          key: 'positioned',
          placement: { kind: 'positioned', at: { x: 10, y: 20 }, self: 'top-left' },
        },
      ],
    });
    expect(() => OverlayLayoutSchema.parse(normalized.ir.children[2])).not.toThrow();
    expect(normalized.contributions.flatMap(contribution => contribution.providers)).toEqual([
      flexLayoutProvider,
      gridLayoutProvider,
      overlayLayoutProvider,
    ]);
  });

  it('将省略的项目键保留在 Source IR 之外', () => {
    const normalized = normalizeScene(
      scene({
        children: [
          flexLayout({
            children: [{ child: { type: 'node', position: [0, 0] } }],
          }),
        ],
      }),
    );

    const item = (normalized.ir.children[0] as { children: Array<Record<string, unknown>> }).children[0];

    expect(item).not.toHaveProperty('key');
  });

  it('拒绝 Source schema 边界处的外部 Vanilla 嵌入有效负载', () => {
    const embed = flexLayout({});

    expect(() =>
      GridLayoutSchema.parse({
        namespace: 'layout',
        type: 'grid',
        columns: [{ kind: 'fixed', value: 10 }],
        children: [
          {
            kind: LayoutItemKind.Grid,
            key: 'invalid',
            child: embed,
          },
        ],
      }),
    ).toThrow();
  });

  it('标准化 SVG SSR 的嵌套规范布局，没有 DOM 状态', () => {
    const input = scene({
      children: [
        flexLayout({
          children: [
            {
              key: 'grid',
              child: nestedGrid,
            },
          ],
        }),
      ],
    });
    const normalized = normalizeScene(input);

    expect(normalized.ir.children[0]).toMatchObject({
      namespace: 'layout',
      type: 'flex',
      children: [
        {
          kind: 'flex',
          key: 'grid',
          child: { namespace: 'layout', type: 'grid' },
        },
      ],
    });
    expect(normalized.contributions.flatMap(contribution => contribution.providers)).toEqual([flexLayoutProvider]);
    expect(renderToSvg(compileToScene(input, { compile: { composites: [gridLayoutDefinition] } }).scene)).toMatch(
      /^<svg/,
    );
  });

  it('通过输入项转发嵌套的 Layout 依赖项，无需 React 参与', () => {
    const nestedGridEmbed = gridLayout({ columns: [{ kind: 'fixed', value: 10 }] });
    const input = scene({
      children: [
        flexLayout({
          children: [
            {
              key: 'grid',
              child: nestedGridEmbed,
            },
          ],
        }),
      ],
    });

    const normalized = normalizeScene(input);

    expect(normalized.ir.children[0]).toMatchObject({
      namespace: 'layout',
      type: 'flex',
      children: [{ kind: LayoutItemKind.Flex, key: 'grid', child: { namespace: 'layout', type: 'grid' } }],
    });
    expect(normalized.contributions[0]).toEqual({
      roots: [flexLayoutProvider.key, gridLayoutProvider.key],
      providers: [flexLayoutProvider, gridLayoutProvider],
    });
  });

  it('缺少 normalizeChildren 或子项归一化结果非单一子节点时抛出 AuthoringInvalid', () => {
    const missingContext = {} as InputEmbedContext;
    expect(() => flexLayoutInputEmbedAdapter.lower({}, missingContext)).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { operation: 'normalizeLayoutItems' },
      }),
    );
    expect(() => trackLayoutInputEmbedAdapter.lower({}, missingContext)).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { operation: 'normalizeTrackLayoutItems' },
      }),
    );

    const multiChildContext: InputEmbedContext = {
      id: 'test',
      kind: 'layout.flex',
      identityPath: [],
      normalizeChildren: () => ({
        children: [
          { type: 'node', position: [0, 0] },
          { type: 'node', position: [10, 0] },
        ],
        providerDependencies: { roots: [], providers: [] },
        authoringSites: [],
      }),
    };
    expect(() =>
      flexLayoutInputEmbedAdapter.lower(
        { children: [{ child: { type: 'node', position: [0, 0] } }] },
        multiChildContext,
      ),
    ).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { childCount: 2 },
      }),
    );
    expect(() =>
      trackLayoutInputEmbedAdapter.lower(
        { children: [{ slots: [{ type: 'node', position: [0, 0] }] }] },
        multiChildContext,
      ),
    ).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { childCount: 2, itemIndex: 0, slotIndex: 0 },
      }),
    );
  });
});
