import type { IRScene } from '@retikz/core';
import { ChildSchema, createCompositeInputBindings } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import type { InputLayoutGuides, LayoutGuides } from '../../src';
import {
  createFlexLayout,
  createGridLayout,
  createOverlayLayout,
  createTrackLayout,
  flexLayoutDefinition,
  gridLayoutDefinition,
  LayoutItemKind,
  LayoutOverflow,
  createLayoutGuides,
  layoutGuides,
  overlayLayoutDefinition,
  trackLayoutDefinition,
} from '../../src';
import { ArtifactLeafDefinition, leaf, compile, compositeArtifacts } from '../helpers/artifact';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

describe('布局辅助绘制', () => {
  it('默认投影直接使用空轨道、跨轨槽位、物理行、间隔类型和显式定位锚点', () => {
    const fixed = (value: number) => ({ kind: 'fixed' as const, value });
    const output = compile([
      createGridLayout({
        columns: [fixed(10), fixed(20), fixed(30)],
        rows: [fixed(8)],
        gap: { column: 2, row: 0 },
        children: [{ kind: 'grid', column: { start: 0, span: 2 }, child: leaf('span', 32, 8) }],
      }),
      createFlexLayout({
        size: { x: fixed(60), y: fixed(32) },
        wrap: 'wrap',
        justifyContent: 'space-between',
        gap: { column: 2, row: 3 },
        children: [20, 20, 30].map((width, index) => ({
          kind: 'flex',
          shrink: 0,
          basis: width,
          child: leaf('f' + index, width, 8),
        })),
      }),
      createOverlayLayout({
        size: { x: fixed(50), y: fixed(25) },
        children: [
          { kind: 'overlay', child: leaf('aligned', 5, 5) },
          { kind: 'overlay', child: leaf('positioned', 5, 5), placement: { kind: 'positioned', at: { x: 30, y: 15 } } },
        ],
      }),
    ]);
    const [grid, flex, overlay] = compositeArtifacts(output).map(entry => entry.value);
    const paths = (artifact: typeof grid) => {
      const [group] = layoutGuides(artifact, { color: '#123456' });
      if (group.type !== 'scope' || 'namespace' in group) throw Error('expected guide scope');
      return group.children.map(child => ChildSchema.parse(child));
    };
    const rectangle = (from: Array<number>, to: Array<number>) =>
      expect.objectContaining({
        children: expect.arrayContaining([{ type: 'step', kind: 'rectangle', from, to }]),
      });
    expect(paths(grid)).toEqual(expect.arrayContaining([rectangle([34, 0], [64, 8]), rectangle([0, 0], [32, 8])]));
    if (flex.kind !== 'flex') throw Error('expected Flex artifact');
    expect(flex.lines).toHaveLength(2);
    expect(new Set(flex.spacing.map(space => space.kind))).toEqual(new Set(['gap', 'distributed']));
    const onlyGaps = createLayoutGuides({ defaultVisible: false, layers: { gap: { color: '#abcdef' } } });
    const [gaps] = onlyGaps(flex, { color: '#123456' });
    if (gaps.type !== 'scope' || 'namespace' in gaps) throw Error('expected gap scope');
    expect(gaps.children).toHaveLength(flex.spacing.filter(space => space.kind === 'gap').length);
    for (const child of gaps.children)
      expect(child).toMatchObject({ style: { stroke: '#abcdef', fill: { rotation: -45, color: '#abcdef' } } });
    expect(onlyGaps(overlay, { color: '#123456' })).toEqual([]);
    const themeGaps = createLayoutGuides({ defaultVisible: false, layers: { gap: true } });
    const [inheritedGaps] = themeGaps(flex, { color: '#123456' });
    if (inheritedGaps.type !== 'scope' || 'namespace' in inheritedGaps) throw Error('expected theme gap scope');
    for (const child of inheritedGaps.children)
      expect(child).toMatchObject({ style: { stroke: '#123456', fill: { rotation: -45, color: '#123456' } } });
    const withoutBoundsAndGaps = createLayoutGuides({ layers: { bounds: false, gap: false } });
    const [filtered] = withoutBoundsAndGaps(flex, { color: '#123456' });
    const [full] = layoutGuides(flex, { color: '#123456' });
    if (filtered.type !== 'scope' || 'namespace' in filtered || full.type !== 'scope' || 'namespace' in full)
      throw Error('expected flex guide scopes');
    expect(filtered.children).toHaveLength(
      full.children.length - 2 - flex.spacing.filter(space => space.kind === 'gap').length,
    );
    const flexPaths = paths(flex);
    for (const line of flex.lines)
      expect(flexPaths).toContainEqual(
        rectangle(
          [line.bounds.x, line.bounds.y],
          [line.bounds.x + line.bounds.width, line.bounds.y + line.bounds.height],
        ),
      );
    expect(flexPaths).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          style: expect.objectContaining({
            fill: expect.objectContaining({ kind: 'pattern', rotation: -45, color: '#123456' }),
          }),
        }),
        expect.objectContaining({ style: expect.objectContaining({ stroke: '#123456', dashPattern: [6, 4] }) }),
      ]),
    );
    const overlayPaths = paths(overlay);
    expect(overlayPaths).toHaveLength(6); // 两个容器框、两个槽位，只有 positioned 项追加两个标记
    expect(overlayPaths).toContainEqual(rectangle([28, 13], [32, 17]));
    expect(overlayPaths).toContainEqual(
      expect.objectContaining({ children: expect.arrayContaining([{ type: 'step', kind: 'move', to: [26, 15] }]) }),
    );
  });

  it('关闭 shouldCaptureArtifacts 但开启本地或子树 guides 时四个布局均正常绘制辅助线且非法配置仍报错', () => {
    const cases = [
      {
        definition: overlayLayoutDefinition,
        ir: createOverlayLayout({
          size: { x: { kind: 'fixed', value: 80 }, y: { kind: 'fixed', value: 40 } },
          children: [{ kind: LayoutItemKind.Overlay, key: 'a', child: leaf('a', 20, 10) }],
        }),
      },
      {
        definition: flexLayoutDefinition,
        ir: createFlexLayout({
          gap: 6,
          children: [
            { kind: LayoutItemKind.Flex, key: 'a', child: leaf('a', 20, 10) },
            { kind: LayoutItemKind.Flex, key: 'b', child: leaf('b', 16, 12) },
          ],
        }),
      },
      {
        definition: gridLayoutDefinition,
        ir: createGridLayout({
          columns: [{ kind: 'fixed', value: 24 }],
          children: [{ kind: LayoutItemKind.Grid, key: 'a', child: leaf('a', 20, 10) }],
        }),
      },
      {
        definition: trackLayoutDefinition,
        ir: createTrackLayout({
          tracks: [{ size: { kind: 'content', mode: 'natural' } }],
          children: [{ kind: LayoutItemKind.Track, key: 'a', slots: [leaf('a', 20, 10)] }],
        }),
      },
    ] as const;

    for (const entry of cases) {
      const scene: IRScene = { type: 'scene', version: 1, children: [entry.ir] };
      const options = {
        composites: [ArtifactLeafDefinition, entry.definition],
        compositeInputs: createCompositeInputBindings(scene, [
          { path: ['children', 0], input: { guides: layoutGuides } },
        ]),
      };

      const disabled = compileTestResult(scene, options);
      const enabled = compileTestResultWithArtifacts(scene, options);
      const withoutGuides = compileTestResult(scene, { composites: [ArtifactLeafDefinition, entry.definition] });
      expect(disabled.artifacts).toBeUndefined();
      expect(enabled.artifacts).toHaveLength(1);
      expect(disabled.scene).toEqual(enabled.scene);
      expect(disabled.scene).not.toEqual(withoutGuides.scene);
    }

    const nestedScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createFlexLayout({
          children: [
            {
              kind: LayoutItemKind.Flex,
              key: 'inner',
              child: createOverlayLayout({
                size: { x: { kind: 'fixed', value: 40 }, y: { kind: 'fixed', value: 20 } },
                children: [{ kind: LayoutItemKind.Overlay, key: 'a', child: leaf('a', 10, 10) }],
              }),
            },
          ],
        }),
      ],
    };
    const nestedComposites = [ArtifactLeafDefinition, flexLayoutDefinition, overlayLayoutDefinition];
    const subtreeDisabled = compileTestResult(nestedScene, {
      composites: nestedComposites,
      compositeInputs: createCompositeInputBindings(nestedScene, [
        { path: ['children', 0], input: { guides: { draw: layoutGuides, scope: 'subtree' } } },
      ]),
    });
    const subtreeEnabled = compileTestResultWithArtifacts(nestedScene, {
      composites: nestedComposites,
      compositeInputs: createCompositeInputBindings(nestedScene, [
        { path: ['children', 0], input: { guides: { draw: layoutGuides, scope: 'subtree' } } },
      ]),
    });
    const subtreePlain = compileTestResult(nestedScene, { composites: nestedComposites });
    expect(subtreeDisabled.artifacts).toBeUndefined();
    expect(subtreeEnabled.artifacts).toHaveLength(2);
    expect(subtreeDisabled.scene).toEqual(subtreeEnabled.scene);
    expect(subtreeDisabled.scene).not.toEqual(subtreePlain.scene);

    expect(() =>
      compileTestResult(nestedScene, {
        composites: nestedComposites,
        compositeInputs: createCompositeInputBindings(nestedScene, [
          { path: ['children', 0], input: { guides: 'invalid' } },
        ]),
      }),
    ).toThrow(/Layout guides/);
  });

  it('祖先的路径填充和旋转不改变默认辅助框', () => {
    const nestedLayout = createFlexLayout({
      children: [
        {
          kind: LayoutItemKind.Flex,
          child: createGridLayout({
            overflow: LayoutOverflow.Clip,
            columns: [{ kind: 'fixed', value: 30 }],
            rows: [{ kind: 'fixed', value: 20 }],
          }),
        },
      ],
    });
    const render = (styled: boolean) => {
      const scene: IRScene = {
        type: 'scene',
        version: 1,
        children: [
          {
            type: 'scope',
            ...(styled
              ? { defaults: { style: { fill: '#aabbcc' }, path: { rotate: 35, scale: 2, style: { fill: '#aa3399' } } } }
              : {}),
            children: [nestedLayout],
          },
        ],
      };
      return compileTestResult(scene, {
        composites: [flexLayoutDefinition, gridLayoutDefinition],
        compositeInputs: createCompositeInputBindings(scene, [
          { path: ['children', 0, 'children', 0, 'children', 0, 'child'], input: { guides: layoutGuides } },
        ]),
      }).scene.primitives;
    };

    const plain = render(false);
    expect(JSON.stringify(plain)).toContain('"paintOnly":true');
    expect(render(true)).toEqual(plain);
  });

  it('辅助框始终绘制在常规内容下方，即使 Overlay 子项声明极低负 zIndex', () => {
    const scene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createOverlayLayout({
          size: { x: { kind: 'fixed', value: 60 }, y: { kind: 'fixed', value: 40 } },
          children: [
            {
              kind: LayoutItemKind.Overlay,
              zIndex: -9999,
              child: { type: 'node', id: 'bottom', position: [0, 0], text: 'bottom' },
            },
          ],
        }),
      ],
    };
    const result = compileTestResult(scene, {
      composites: [overlayLayoutDefinition],
      compositeInputs: createCompositeInputBindings(scene, [
        { path: ['children', 0], input: { guides: layoutGuides } },
      ]),
    });
    const container = result.scene.primitives[0];
    expect(container.type).toBe('group');
    if (container.type !== 'group') throw Error('expected overlay group');
    expect(container.children).toHaveLength(2);
    expect(container.children[0]).toMatchObject({ type: 'group', paintOnly: true, pointerEvents: 'none' });
    expect(container.children[1]).toMatchObject({ type: 'group' });
    expect(container.children[1]).not.toHaveProperty('paintOnly');
  });

  it('本地 guides 覆盖不截断祖先绑定；子树覆盖仅影响自己的分支并穿透普通 Scope', () => {
    const marker =
      (id: string): LayoutGuides =>
      artifact => [{ type: 'node', position: [0, 0], layout: { textWrap: 'nowrap' }, text: id + '-' + artifact.kind }];
    const outer = marker('outer');
    const inner = marker('inner');
    const nestedScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createFlexLayout({
          children: [
            {
              kind: LayoutItemKind.Flex,
              child: createGridLayout({
                columns: [{ kind: 'fixed', value: 20 }],
                children: [{ kind: LayoutItemKind.Grid, child: createOverlayLayout({}) }],
              }),
            },
            {
              kind: LayoutItemKind.Flex,
              child: createGridLayout({ columns: [{ kind: 'fixed', value: 20 }] }),
            },
          ],
        }),
      ],
    };
    const render = (guides: InputLayoutGuides) =>
      JSON.stringify(
        compileTestResult(nestedScene, {
          composites: [flexLayoutDefinition, gridLayoutDefinition, overlayLayoutDefinition],
          compositeInputs: createCompositeInputBindings(nestedScene, [
            { path: ['children', 0], input: { guides: { draw: outer, scope: 'subtree' } } },
            { path: ['children', 0, 'children', 0, 'child'], input: { guides } },
          ]),
        }).scene.primitives,
      );

    const self = render(inner);
    expect(self).toContain('outer-flex');
    expect(self).toContain('inner-grid');
    expect(self).toContain('outer-overlay');
    expect(self).not.toContain('inner-overlay');
    expect(render({ draw: inner, scope: 'self' })).toBe(self);

    const subtree = render({ draw: inner, scope: 'subtree' });
    expect(subtree).toContain('inner-overlay');
    expect(subtree).not.toContain('outer-overlay');
    expect(subtree).toContain('outer-grid');

    const throughScopeScene: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        createFlexLayout({
          children: [
            {
              kind: LayoutItemKind.Flex,
              child: {
                type: 'scope',
                children: [createGridLayout({ columns: [{ kind: 'fixed', value: 20 }] })],
              },
            },
          ],
        }),
      ],
    };
    const throughScope = JSON.stringify(
      compileTestResult(throughScopeScene, {
        composites: [flexLayoutDefinition, gridLayoutDefinition],
        compositeInputs: createCompositeInputBindings(throughScopeScene, [
          { path: ['children', 0], input: { guides: { draw: outer, scope: 'subtree' } } },
        ]),
      }).scene.primitives,
    );
    expect(throughScope).toContain('outer-flex');
    expect(throughScope).toContain('outer-grid');
  });
});
