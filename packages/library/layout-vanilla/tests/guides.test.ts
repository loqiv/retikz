import { LayoutAlignment, layoutGuides } from '@retikz/layout';
import type { LayoutGuides } from '@retikz/layout';
import { compileToScene, normalizeScene, scene } from '@retikz/vanilla';
import { describe, expect, it } from 'vitest';

import { flexLayout, gridLayout, overlayLayout, trackLayout } from '../src';

describe('Vanilla guides 运行时输入透传', () => {
  it('四类布局的 guides 不写入持久化 IR，且精确透传到 runtimeInputs 对应路径', () => {
    const subtreeGuides = { draw: layoutGuides, scope: 'subtree' as const };
    const plain = normalizeScene(
      scene({
        children: [
          flexLayout({
            children: [
              {
                child: gridLayout({
                  columns: [{ kind: 'fixed', value: 30 }],
                  children: [{ child: overlayLayout({}) }],
                }),
              },
            ],
          }),
          trackLayout({
            children: [{ slots: [{ type: 'node', position: [0, 0], text: 'row' }] }],
          }),
        ],
      }),
    );
    const guided = normalizeScene(
      scene({
        children: [
          flexLayout({
            guides: subtreeGuides,
            children: [
              {
                child: gridLayout({
                  columns: [{ kind: 'fixed', value: 30 }],
                  guides: layoutGuides,
                  children: [{ child: overlayLayout({ guides: layoutGuides }) }],
                }),
              },
            ],
          }),
          trackLayout({
            guides: layoutGuides,
            children: [{ slots: [{ type: 'node', position: [0, 0], text: 'row' }] }],
          }),
        ],
      }),
    );

    expect(guided.ir).toEqual(plain.ir);
    expect(guided.runtimeInputs).toEqual([
      { path: ['children', 0], input: { guides: subtreeGuides } },
      { path: ['children', 0, 'children', 0, 'child'], input: { guides: layoutGuides } },
      { path: ['children', 0, 'children', 0, 'child', 'children', 0, 'child'], input: { guides: layoutGuides } },
      { path: ['children', 1], input: { guides: layoutGuides } },
    ]);
  });

  it('嵌套容器开启 guides 时完成端到端辅助框绘制且不改变布局与产物', () => {
    const build = (guides?: LayoutGuides) =>
      scene({
        children: [
          flexLayout({
            children: [
              {
                child: gridLayout({
                  overflow: 'clip',
                  columns: [{ kind: 'fixed', value: 30 }],
                  rows: [{ kind: 'fixed', value: 20 }],
                  guides,
                }),
              },
            ],
          }),
        ],
      });

    const off = build();
    const on = build((artifact, appearance) => {
      expect(artifact.kind).toBe('grid');
      return layoutGuides(artifact, appearance);
    });

    const defaultGuided = compileToScene(on);
    expect('artifacts' in defaultGuided).toBe(false);
    expect(JSON.stringify(defaultGuided.scene.primitives)).toContain('"paintOnly":true');

    const baseline = compileToScene(off, { reconciler: { shouldCaptureArtifacts: true } });
    const enabled = compileToScene(on, { reconciler: { shouldCaptureArtifacts: true } });
    expect(enabled.artifacts).toEqual(baseline.artifacts);
    expect(enabled.scene.layout).toEqual(baseline.scene.layout);
    expect(enabled.scene).toEqual(defaultGuided.scene);
  });

  it('TrackLayout 开启 guides subtree 时穿透裸槽与包装槽中的嵌套布局', () => {
    const compiled = compileToScene(
      scene({
        children: [
          trackLayout({
            guides: { draw: layoutGuides, scope: 'subtree' },
            children: [
              {
                slots: [
                  null,
                  flexLayout({
                    children: [{ child: { type: 'node', position: [0, 0], text: 'nested-flex' } }],
                  }),
                  {
                    child: gridLayout({
                      columns: [{ kind: 'fixed', value: 20 }],
                      children: [{ child: { type: 'node', position: [0, 0], text: 'nested-grid' } }],
                    }),
                    justify: LayoutAlignment.End,
                  },
                ],
              },
            ],
          }),
        ],
      }),
    );

    expect(JSON.stringify(compiled.scene.primitives).match(/"paintOnly":true/g)).toHaveLength(3);
  });
});
