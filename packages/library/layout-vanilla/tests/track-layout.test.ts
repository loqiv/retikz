import {
  LayoutAlignment,
  LayoutAxisSizeKind,
  LayoutItemKind,
  createGridLayout,
  createTrackLayout,
  gridLayoutDefinition,
  layoutGuides,
  trackLayoutDefinition,
} from '@retikz/layout';
import type { InputEmbedAdapter } from '@retikz/vanilla';
import { compileToScene, embed, normalizeScene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { flexLayout, gridLayout, trackLayout } from '../src';

describe('Vanilla trackLayout 适配与多槽绑定', () => {
  it('与 createTrackLayout 产出等价持久化 IR 且 guides 不写入源 IR', () => {
    const labelNode = { type: 'node' as const, id: 'lbl', position: [0, 0] as [number, number], text: 'Name' };
    const valueNode = { type: 'node' as const, id: 'val', position: [0, 0] as [number, number], text: 'Alice' };

    const plainInput = {
      type: 'scene' as const,
      children: [
        trackLayout({
          size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 240 }, y: { kind: LayoutAxisSizeKind.Content } },
          slotGap: 8,
          children: [
            {
              kind: LayoutItemKind.Track,
              key: 'row-0',
              slots: [labelNode, null, { child: valueNode, justify: LayoutAlignment.End }],
            },
          ],
        }),
      ],
    };
    const guidedInput = {
      type: 'scene' as const,
      children: [
        trackLayout({
          size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 240 }, y: { kind: LayoutAxisSizeKind.Content } },
          slotGap: 8,
          guides: layoutGuides,
          children: [
            {
              kind: LayoutItemKind.Track,
              key: 'row-0',
              slots: [labelNode, null, { child: valueNode, justify: LayoutAlignment.End }],
            },
          ],
        }),
      ],
    };

    const normalizedPlain = normalizeScene(plainInput);
    const normalizedGuided = normalizeScene(guidedInput);
    expect(normalizedGuided.ir).toEqual(normalizedPlain.ir);
    expect(normalizedPlain.ir.children[0]).toEqual(
      createTrackLayout({
        size: { x: { kind: LayoutAxisSizeKind.Fixed, value: 240 }, y: { kind: LayoutAxisSizeKind.Content } },
        slotGap: 8,
        children: [
          {
            kind: LayoutItemKind.Track,
            key: 'row-0',
            slots: [labelNode, null, { child: valueNode, justify: LayoutAlignment.End }],
          },
        ],
      }),
    );

    const compiledPlain = compileToScene(plainInput, { reconciler: { shouldCaptureArtifacts: true } });
    const compiledGuided = compileToScene(guidedInput, { reconciler: { shouldCaptureArtifacts: true } });
    expect(compiledGuided.artifacts).toEqual(compiledPlain.artifacts);
    expect(JSON.stringify(compiledGuided.scene.primitives)).toContain('"paintOnly":true');
    expect(JSON.stringify(compiledPlain.scene.primitives)).not.toContain('"paintOnly":true');
  });

  it('含空槽、两个匿名嵌套 composite 独立 runtimeInput 及 guides subtree 均精确命中各自槽路径', () => {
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
    const makeEchoEmbed = (payload: string) => {
      const adapter: InputEmbedAdapter<unknown> = {
        kind: `echo.${payload}`,
        lower: () => ({
          node: createGridLayout({ columns: [{ kind: 'fixed', value: 10 }] }),
          runtimeInputs: [{ path: [], input: payload }],
          providerDependencies: { roots: [], providers: [] },
        }),
      };
      return embed({ adapter, props: {} });
    };

    const echoCompiled = compileToScene(
      {
        type: 'scene',
        children: [
          trackLayout({
            children: [
              {
                kind: LayoutItemKind.Track,
                slots: [
                  null,
                  makeEchoEmbed('bare-slot-payload'),
                  { child: makeEchoEmbed('wrapped-slot-payload'), justify: LayoutAlignment.End },
                ],
              },
            ],
          }),
        ],
      },
      { compile: { composites: [trackLayoutDefinition, echoDef] } },
    );

    const echoText = JSON.stringify(echoCompiled.scene);
    expect(echoText).toContain('bare-slot-payload');
    expect(echoText).toContain('wrapped-slot-payload');

    // 验证 guides subtree 同时穿透裸槽与包装槽中的嵌套布局（共 3 处 paintOnly 辅助框）
    const subtreeCompiled = compileToScene({
      type: 'scene',
      children: [
        trackLayout({
          guides: { draw: layoutGuides, scope: 'subtree' },
          children: [
            {
              kind: LayoutItemKind.Track,
              slots: [
                null,
                flexLayout({
                  children: [
                    { kind: LayoutItemKind.Flex, child: { type: 'node', position: [0, 0], text: 'nested-flex' } },
                  ],
                }),
                {
                  child: gridLayout({
                    columns: [{ kind: 'fixed', value: 20 }],
                    children: [
                      { kind: LayoutItemKind.Grid, child: { type: 'node', position: [0, 0], text: 'nested-grid' } },
                    ],
                  }),
                  justify: LayoutAlignment.End,
                },
              ],
            },
          ],
        }),
      ],
    });

    expect(JSON.stringify(subtreeCompiled.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(3);
  });
});
