import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  LayoutItemKind,
  RetikzLayoutError,
  RetikzLayoutErrorCode,
  createGridLayout,
  createTrackLayout,
  flexLayoutProvider,
  gridLayoutDefinition,
  gridLayoutProvider,
  layoutGuides,
  trackLayoutDefinition,
  trackLayoutProvider,
} from '@retikz/layout';
import type { InputEmbedAdapter, InputEmbedContext } from '@retikz/vanilla';
import { compileToScene, embed, normalizeScene, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { flexLayout, gridLayout, trackLayout, trackLayoutInputEmbedAdapter } from '../src';

describe('多槽轨道布局适配器（TrackLayout）', () => {
  it('空容器仅注册自身 provider，正确处理 guides 短路与 authoring 元数据', () => {
    const rootAuthoring = { source: 'track-empty' };
    const plain = normalizeScene(scene({ children: [trackLayout({}, rootAuthoring)] }));

    expect(plain.contributions).toEqual([{ roots: [trackLayoutProvider.key], providers: [trackLayoutProvider] }]);
    expect(plain.runtimeInputs).toBeUndefined();
    expect(plain.authoringSites.map(site => site.authoring)).toEqual([rootAuthoring]);

    const guided = normalizeScene(scene({ children: [trackLayout({ guides: layoutGuides })] }));
    expect(guided.ir).toEqual(plain.ir);
    expect(guided.runtimeInputs).toEqual([{ path: ['children', 0], input: { guides: layoutGuides } }]);
  });

  it('裸槽、裸空槽、包装槽与包装空槽均生成与 createTrackLayout 等价的持久化 IR', () => {
    const labelNode = { type: 'node' as const, id: 'lbl', position: [0, 0] as [number, number], text: 'Name' };
    const valueNode = { type: 'node' as const, id: 'val', position: [0, 0] as [number, number], text: 'Alice' };

    const normalized = normalizeScene(
      scene({
        children: [
          trackLayout({
            size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 240 }, y: { kind: LayoutAxisSizeKind.Content } },
            slotGap: 8,
            children: [
              {
                key: 'row-0',
                slots: [
                  labelNode,
                  null,
                  { child: null },
                  { child: null, justify: LayoutAlignment.Center },
                  { child: valueNode, justify: LayoutAlignment.End },
                ],
              },
              {
                slots: [labelNode],
              },
            ],
          }),
        ],
      }),
    );

    expect(normalized.ir.children[0]).toEqual(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 240 }, y: { kind: LayoutAxisSizeKind.Content } },
        slotGap: 8,
        children: [
          {
            kind: LayoutItemKind.Track,
            key: 'row-0',
            slots: [
              labelNode,
              null,
              null,
              { child: null, justify: LayoutAlignment.Center },
              { child: valueNode, justify: LayoutAlignment.End },
            ],
          },
          {
            kind: LayoutItemKind.Track,
            slots: [labelNode],
          },
        ],
      }),
    );
    const omittedKeyItem = (normalized.ir.children[0] as { children: Array<Record<string, unknown>> }).children[1];
    expect(omittedKeyItem).not.toHaveProperty('key');
  });

  it('多槽嵌套子项只下沉一次，转发依赖与 authoringSites，并精确区分裸槽与包装槽 runtimeInputs 路径', () => {
    const echoDef: typeof gridLayoutDefinition = {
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
    let lowerCalls = 0;
    const makeEchoEmbed = (payload: string) => {
      const adapter: InputEmbedAdapter<unknown> = {
        kind: `echo.${payload}`,
        lower: () => {
          lowerCalls++;
          return {
            node: createGridLayout({ columns: [{ kind: 'fixed', value: 10 }] }),
            runtimeInputs: [{ path: [], input: payload }],
            providerDependencies: { roots: [], providers: [] },
          };
        },
      };
      return embed({ adapter, props: {} });
    };

    const echoInput = scene({
      children: [
        trackLayout({
          children: [
            {
              slots: [
                null,
                makeEchoEmbed('bare-slot-payload'),
                { child: makeEchoEmbed('wrapped-slot-payload'), justify: LayoutAlignment.End },
              ],
            },
          ],
        }),
      ],
    });
    const echoNormalized = normalizeScene(echoInput);
    expect(lowerCalls).toBe(2);
    expect(echoNormalized.runtimeInputs).toEqual([
      { path: ['children', 0, 'children', 0, 'slots', 1], input: 'bare-slot-payload' },
      { path: ['children', 0, 'children', 0, 'slots', 2, 'child'], input: 'wrapped-slot-payload' },
    ]);

    const echoCompiled = compileToScene(echoInput, {
      compile: { composites: [trackLayoutDefinition, echoDef] },
    });
    expect(lowerCalls).toBe(4);
    const echoText = JSON.stringify(echoCompiled.scene);
    expect(echoText).toContain('bare-slot-payload');
    expect(echoText).toContain('wrapped-slot-payload');

    const rootAuthoring = { site: 'track-root' };
    const bareAuthoring = { site: 'bare-flex' };
    const wrappedAuthoring = { site: 'wrapped-grid' };
    const nestedNormalized = normalizeScene(
      scene({
        children: [
          trackLayout(
            {
              children: [
                {
                  slots: [
                    null,
                    flexLayout({}, bareAuthoring),
                    { child: gridLayout({ columns: [{ kind: 'fixed', value: 20 }] }, wrappedAuthoring) },
                  ],
                },
              ],
            },
            rootAuthoring,
          ),
        ],
      }),
    );

    expect(nestedNormalized.contributions[0]).toEqual({
      roots: [trackLayoutProvider.key, flexLayoutProvider.key, gridLayoutProvider.key],
      providers: [trackLayoutProvider, flexLayoutProvider, gridLayoutProvider],
    });
    expect(nestedNormalized.authoringSites.map(site => site.authoring)).toEqual([
      rootAuthoring,
      bareAuthoring,
      wrappedAuthoring,
    ]);
  });

  it('缺少 normalizeChildren 或槽位归一化非单节点时抛出带索引详情的 AuthoringInvalid', () => {
    const missingContext = {} as InputEmbedContext;
    expect(() => trackLayoutInputEmbedAdapter.lower({}, missingContext)).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { operation: 'normalizeTrackLayoutItems' },
      }),
    );

    const multiChildContext: InputEmbedContext = {
      id: 'test',
      kind: 'layout.track',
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
      trackLayoutInputEmbedAdapter.lower(
        { children: [{ slots: [null, { child: { type: 'node', position: [0, 0] }, justify: LayoutAlignment.End }] }] },
        multiChildContext,
      ),
    ).toThrowError(
      expect.objectContaining({
        name: RetikzLayoutError.name,
        code: RetikzLayoutErrorCode.AuthoringInvalid,
        details: { childCount: 2, itemIndex: 0, slotIndex: 1 },
      }),
    );
  });
});
