import { layoutGuides } from '@retikz/layout';
import type { InputLayoutGuides, LayoutGuides } from '@retikz/layout';
import { compileToScene, node, normalizeScene, scope } from '@retikz/vanilla';
import { expect, it } from 'vitest';

import { flexLayout, gridLayout, overlayLayout } from '../src';

const source = (guides?: LayoutGuides) => ({
  type: 'scene' as const,
  children: [
    flexLayout({
      children: [
        {
          kind: 'flex',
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

it('只为嵌套 Grid 绘制辅助框，不改变源 IR、父布局或产物', () => {
  const off = source();
  const on = source((artifact, appearance) => {
    expect(artifact.kind).toBe('grid');
    return layoutGuides(artifact, appearance);
  });
  expect(normalizeScene(on).ir).toEqual(normalizeScene(off).ir);
  const defaultGuided = compileToScene(on);
  expect('artifacts' in defaultGuided).toBe(false);
  expect(defaultGuided.artifacts).toBeUndefined();
  expect(JSON.stringify(defaultGuided.scene.primitives)).toContain('"paintOnly":true');

  const baseline = compileToScene(off, { reconciler: { shouldCaptureArtifacts: true } });
  const enabled = compileToScene(on, { reconciler: { shouldCaptureArtifacts: true } });
  expect(enabled.artifacts).toEqual(baseline.artifacts);
  expect(enabled.scene.layout).toEqual(baseline.scene.layout);
  expect(enabled.scene).toEqual(defaultGuided.scene);
  expect(JSON.stringify(enabled.scene.primitives)).toContain('"pointerEvents":"none"');
  expect(JSON.stringify(enabled.scene.primitives)).toContain('"paintOnly":true');
  expect(compileToScene(source(() => [])).scene).toEqual(baseline.scene);
});

it('祖先的路径填充和旋转不改变默认辅助框', () => {
  const children = source(layoutGuides).children;
  const render = (styled: boolean) =>
    compileToScene({
      type: 'scene',
      children: [
        scope(
          styled
            ? { defaults: { style: { fill: '#aabbcc' }, path: { rotate: 35, scale: 2, style: { fill: '#aa3399' } } } }
            : {},
          children,
        ),
      ],
    }).scene.primitives;
  expect(render(true)).toEqual(render(false));
});

it('辅助框始终绘制在常规内容下方，即使 Overlay 子项声明极低负 zIndex', () => {
  const result = compileToScene({
    type: 'scene',
    children: [
      overlayLayout({
        size: { x: { kind: 'fixed', value: 60 }, y: { kind: 'fixed', value: 40 } },
        guides: layoutGuides,
        children: [{ kind: 'overlay', zIndex: -9999, child: node({ id: 'bottom', position: [0, 0], text: 'bottom' }) }],
      }),
    ],
  });
  const container = result.scene.primitives[0];
  expect(container.type).toBe('group');
  if (container.type !== 'group') throw Error('expected overlay group');
  expect(container.children).toHaveLength(2);
  expect(container.children[0]).toMatchObject({ type: 'group', paintOnly: true, pointerEvents: 'none' });
  expect(container.children[1]).toMatchObject({ type: 'group' });
  expect(container.children[1]).not.toHaveProperty('paintOnly');
});

it('本地覆盖不截断祖先绑定；子树覆盖仅影响自己的分支', () => {
  const marker =
    (id: string): LayoutGuides =>
    artifact => [{ type: 'node', position: [0, 0], layout: { textWrap: 'nowrap' }, text: id + '-' + artifact.kind }];
  const outer = marker('outer');
  const inner = marker('inner');
  const render = (guides: InputLayoutGuides) =>
    JSON.stringify(
      compileToScene({
        type: 'scene',
        children: [
          flexLayout({
            guides: { draw: outer, scope: 'subtree' },
            children: [
              {
                kind: 'flex',
                child: gridLayout({
                  columns: [{ kind: 'fixed', value: 20 }],
                  guides,
                  children: [{ kind: 'grid', child: overlayLayout({}) }],
                }),
              },
              { kind: 'flex', child: gridLayout({ columns: [{ kind: 'fixed', value: 20 }] }) },
            ],
          }),
        ],
      }).scene.primitives,
    );
  const self = render(inner);
  expect(self).toContain('outer-flex');
  expect(self).toContain('inner-grid');
  expect(self).toContain('outer-overlay');
  expect(self).not.toContain('inner-overlay');
  const explicitSelf = render({ draw: inner, scope: 'self' });
  expect(explicitSelf).toBe(self);
  const subtree = render({ draw: inner, scope: 'subtree' });
  expect(subtree).toContain('inner-overlay');
  expect(subtree).not.toContain('outer-overlay');
  expect(subtree).toContain('outer-grid');

  const throughScope = JSON.stringify(
    compileToScene({
      type: 'scene',
      children: [
        flexLayout({
          guides: { draw: outer, scope: 'subtree' },
          children: [
            {
              kind: 'flex',
              child: scope({}, [gridLayout({ columns: [{ kind: 'fixed', value: 20 }] })]),
            },
          ],
        }),
      ],
    }).scene.primitives,
  );
  expect(throughScope).toContain('outer-flex');
  expect(throughScope).toContain('outer-grid');
});
