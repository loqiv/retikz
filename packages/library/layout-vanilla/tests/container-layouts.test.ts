import {
  LayoutItemKind,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
  createFlexLayout,
  createGridLayout,
  createOverlayLayout,
  flexLayoutProvider,
  gridLayoutDefinition,
  gridLayoutProvider,
  layoutGuides,
  overlayLayoutProvider,
} from '@retikz/layout';
import type { InputEmbedAdapter, InputEmbedContext, InputEmbedContribution } from '@retikz/vanilla';
import { compileToScene, embed, normalizeScene, renderToSvg, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { flexLayout, flexLayoutInputEmbedAdapter, gridLayout, overlayLayout } from '../src';

const nestedGridIr = createGridLayout({
  children: [{ kind: 'grid', child: { type: 'node', text: 'grid-leaf', position: [0, 0] } }],
  columns: [{ kind: 'fixed', value: 120 }],
});

describe('单子项布局适配器（Flex / Grid / Overlay）', () => {
  it('空容器仅注册自身 provider，且在有无 guides 时正确处理短路贡献', () => {
    const plain = normalizeScene(
      scene({
        children: [flexLayout({}), gridLayout({ columns: [{ kind: 'fixed', value: 10 }] }), overlayLayout({})],
      }),
    );

    expect(plain.contributions).toEqual([
      { roots: [flexLayoutProvider.key], providers: [flexLayoutProvider] },
      { roots: [gridLayoutProvider.key], providers: [gridLayoutProvider] },
      { roots: [overlayLayoutProvider.key], providers: [overlayLayoutProvider] },
    ]);
    expect(plain.runtimeInputs).toBeUndefined();

    const guided = normalizeScene(
      scene({
        children: [
          flexLayout({ guides: layoutGuides }),
          gridLayout({ columns: [{ kind: 'fixed', value: 10 }], guides: layoutGuides }),
          overlayLayout({ guides: layoutGuides }),
        ],
      }),
    );

    expect(guided.ir).toEqual(plain.ir);
    expect(guided.runtimeInputs).toEqual([
      { path: ['children', 0], input: { guides: layoutGuides } },
      { path: ['children', 1], input: { guides: layoutGuides } },
      { path: ['children', 2], input: { guides: layoutGuides } },
    ]);
  });

  it('生成等价持久化 IR、自动补齐固定 kind、省略未传 key 并保留 authoring 元数据', () => {
    const flexAuthoring = { source: 'flex-root' };
    const gridAuthoring = { source: 'grid-root' };
    const overlayAuthoring = { source: 'overlay-root' };
    const input = scene({
      children: [
        flexLayout(
          {
            gap: { column: 4, row: 8 },
            children: [{ key: 'nested', child: nestedGridIr }, { child: { type: 'node', position: [0, 0] } }],
          },
          flexAuthoring,
        ),
        gridLayout(
          {
            columns: [{ kind: 'fixed', value: 10 }],
            children: [{ key: 'cell', child: { type: 'node', position: [0, 0] } }],
          },
          gridAuthoring,
        ),
        overlayLayout(
          {
            children: [
              { key: 'aligned', child: { type: 'node', position: [0, 0] } },
              {
                key: 'positioned',
                placement: { kind: 'positioned', at: { x: 10, y: 20 }, self: 'top-left' },
                child: { type: 'node', position: [0, 0] },
              },
            ],
          },
          overlayAuthoring,
        ),
      ],
    });
    const normalized = normalizeScene(input);

    expect(input.children).toMatchObject([
      { adapter: { kind: 'layout.flex' } },
      { adapter: { kind: 'layout.grid' } },
      { adapter: { kind: 'layout.overlay' } },
    ]);
    expect(normalized.ir.children).toEqual([
      createFlexLayout({
        gap: { column: 4, row: 8 },
        children: [
          { kind: LayoutItemKind.Flex, key: 'nested', child: nestedGridIr },
          { kind: LayoutItemKind.Flex, child: { type: 'node', position: [0, 0] } },
        ],
      }),
      createGridLayout({
        columns: [{ kind: 'fixed', value: 10 }],
        children: [{ kind: LayoutItemKind.Grid, key: 'cell', child: { type: 'node', position: [0, 0] } }],
      }),
      createOverlayLayout({
        children: [
          { kind: LayoutItemKind.Overlay, key: 'aligned', child: { type: 'node', position: [0, 0] } },
          {
            kind: LayoutItemKind.Overlay,
            key: 'positioned',
            placement: { kind: 'positioned', at: { x: 10, y: 20 }, self: 'top-left' },
            child: { type: 'node', position: [0, 0] },
          },
        ],
      }),
    ]);

    const omittedKeyItem = (normalized.ir.children[0] as { children: Array<Record<string, unknown>> }).children[1];
    expect(omittedKeyItem).not.toHaveProperty('key');
    expect(normalized.contributions.flatMap(contribution => contribution.providers)).toEqual([
      flexLayoutProvider,
      gridLayoutProvider,
      overlayLayoutProvider,
    ]);
    expect(normalized.authoringSites.map(site => site.authoring)).toEqual([
      flexAuthoring,
      gridAuthoring,
      overlayAuthoring,
    ]);
  });

  it('直接嵌入规范 IR 时不自动注入子级 provider，并支持无 DOM 的 SVG SSR 闭环', () => {
    const input = scene({
      children: [
        flexLayout({
          children: [{ key: 'grid', child: nestedGridIr }],
        }),
      ],
    });
    const normalized = normalizeScene(input);

    expect(normalized.ir.children[0]).toEqual(
      createFlexLayout({
        children: [{ kind: LayoutItemKind.Flex, key: 'grid', child: nestedGridIr }],
      }),
    );
    expect(normalized.contributions.flatMap(contribution => contribution.providers)).toEqual([flexLayoutProvider]);
    expect(renderToSvg(compileToScene(input, { compile: { composites: [gridLayoutDefinition] } }).scene)).toContain(
      '>grid-leaf<',
    );
  });

  it('嵌套嵌入子项只下沉一次，并转发依赖、authoringSites 与重映射后的 runtimeInputs', () => {
    let executed = 0;
    const makeContribution = (): InputEmbedContribution => ({
      node: { type: 'node', position: [0, 0], text: 'prepared-child' },
      providerDependencies: { roots: [], providers: [] },
    });
    const probeAdapter: InputEmbedAdapter<unknown> = {
      kind: 'prepared',
      lower: () => {
        executed++;
        return makeContribution();
      },
    };
    const child = embed({ adapter: probeAdapter, props: {} });
    const containers = [
      flexLayout({ children: [{ child }] }),
      gridLayout({ columns: [{ kind: 'content', mode: 'natural' }], children: [{ child }] }),
      overlayLayout({ children: [{ child }] }),
    ];

    for (const container of containers) {
      const actual = compileToScene({ type: 'scene', children: [container] });
      expect(JSON.stringify(actual.scene)).toContain('prepared-child');
    }
    expect(executed).toBe(3);

    const outerAuthoring = { site: 'outer-flex' };
    const innerAuthoring = { site: 'inner-grid' };
    const nested = normalizeScene(
      scene({
        children: [
          flexLayout(
            {
              children: [
                {
                  key: 'grid',
                  child: gridLayout({ columns: [{ kind: 'fixed', value: 10 }] }, innerAuthoring),
                },
              ],
            },
            outerAuthoring,
          ),
        ],
      }),
    );

    expect(nested.contributions[0]).toEqual({
      roots: [flexLayoutProvider.key, gridLayoutProvider.key],
      providers: [flexLayoutProvider, gridLayoutProvider],
    });
    expect(nested.authoringSites.map(site => site.authoring)).toEqual([outerAuthoring, innerAuthoring]);

    const leafDefinition: typeof gridLayoutDefinition = {
      ...gridLayoutDefinition,
      compose: (_structure, _layout, context) => ({
        children: [
          {
            type: 'node' as const,
            position: [0, 0] as [number, number],
            layout: { textWrap: 'nowrap' as const },
            text: String(context.runtimeInput),
          },
        ],
      }),
    };
    const boundAdapter: InputEmbedAdapter<unknown> = {
      kind: 'bound-leaf',
      lower: () => ({
        node: createGridLayout({ columns: [{ kind: 'fixed', value: 1 }] }),
        runtimeInputs: [{ path: [], input: 'nested-bound-ready' }],
        providerDependencies: { roots: [], providers: [] },
      }),
    };
    const compiled = compileToScene(
      {
        type: 'scene',
        children: [
          flexLayout({
            children: [{ child: embed({ adapter: boundAdapter, props: {} }) }],
          }),
        ],
      },
      { compile: { composites: [leafDefinition] } },
    );

    expect(JSON.stringify(compiled.scene)).toContain('nested-bound-ready');
  });

  it('缺少 normalizeChildren、子项非单节点时抛出 AuthoringInvalid，且子树错误优先于槽位数量错误', () => {
    const missingContext = {} as InputEmbedContext;
    expect(() => flexLayoutInputEmbedAdapter.lower({}, missingContext)).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { operation: 'normalizeLayoutItems' },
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

    let call = 0;
    const subtreeErrorFirstContext: InputEmbedContext = {
      id: 'test',
      kind: 'layout.flex',
      identityPath: [],
      normalizeChildren: () => {
        call++;
        if (call === 1) {
          return {
            children: [
              { type: 'node', position: [0, 0] },
              { type: 'node', position: [10, 0] },
            ],
            providerDependencies: { roots: [], providers: [] },
            authoringSites: [],
          };
        }
        throw new Error('subtree normalization failed');
      },
    };
    expect(() =>
      flexLayoutInputEmbedAdapter.lower(
        {
          children: [{ child: { type: 'node', position: [0, 0] } }, { child: { type: 'node', position: [10, 0] } }],
        },
        subtreeErrorFirstContext,
      ),
    ).toThrow('subtree normalization failed');
  });
});
