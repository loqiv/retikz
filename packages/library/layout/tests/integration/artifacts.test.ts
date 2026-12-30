import type { CompositeLayout, CompositeOutputContext } from '@retikz/core';
import type { IRScene } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';

import type { FlexLayoutCompileArtifact, GridLayoutCompileArtifact, OverlayLayoutCompileArtifact } from '../../src';
import {
  createFlexLayout,
  createGridLayout,
  createOverlayLayout,
  createTrackLayout,
  flexLayoutDefinition,
  FlexLayoutDirection,
  FlexLayoutWrap,
  gridLayoutDefinition,
  LayoutAlignment,
  LayoutItemKind,
  LayoutOverflow,
  LayoutSizeParticipation,
  overlayLayoutDefinition,
  OverlayPlacementKind,
  trackLayoutDefinition,
} from '../../src';
import { ArtifactLeafDefinition, leaf, compile, compileWithWarnings, compositeArtifacts } from '../helpers/artifact';
import { compileTestResult, compileTestResultWithArtifacts } from '../helpers/compilation';

describe('布局编译产物', () => {
  it('返回空默认内容布局的规范零几何图形', () => {
    const output = compile([
      createFlexLayout({}),
      createGridLayout({ columns: [{ kind: 'content', mode: 'natural' }] }),
      createOverlayLayout({}),
    ]);
    const artifacts = compositeArtifacts(output);

    expect(artifacts).toHaveLength(3);

    for (const artifact of artifacts) {
      expect(artifact.value).toMatchObject({
        container: {
          allocationBounds: { x: 0, y: 0, width: 0, height: 0 },
          contentBounds: { x: 0, y: 0, width: 0, height: 0 },
        },
        items: [],
      });
    }
  });

  it('为空布局保留固定分配', () => {
    const output = compile([
      createFlexLayout({ size: { x: { kind: 'fixed', value: 40 }, y: { kind: 'fixed', value: 20 } } }),
      createGridLayout({
        columns: [{ kind: 'fixed', value: 10 }],
        size: { x: { kind: 'fixed', value: 40 }, y: { kind: 'fixed', value: 20 } },
      }),
      createOverlayLayout({ size: { x: { kind: 'fixed', value: 40 }, y: { kind: 'fixed', value: 20 } } }),
    ]);
    const artifacts = compositeArtifacts(output);

    expect(artifacts).toHaveLength(3);

    for (const artifact of artifacts) {
      expect(artifact.value).toMatchObject({
        container: {
          allocationBounds: { x: 0, y: 0, width: 40, height: 20 },
          contentBounds: { x: 0, y: 0, width: 40, height: 20 },
        },
        items: [],
      });
    }
  });

  it('生成确定性有效键，而不与显式键冲突', () => {
    const output = compile([
      createFlexLayout({
        children: [
          { kind: LayoutItemKind.Flex, child: leaf('flex-generated', 10, 10) },
          { kind: LayoutItemKind.Flex, key: 'item:0', child: leaf('flex-explicit', 10, 10) },
        ],
      }),
      createGridLayout({
        columns: [{ kind: 'fixed', value: 10 }],
        children: [
          { kind: LayoutItemKind.Grid, child: leaf('grid-generated', 10, 10) },
          { kind: LayoutItemKind.Grid, key: 'item:0', child: leaf('grid-explicit', 10, 10) },
        ],
      }),
      createOverlayLayout({
        children: [
          { kind: LayoutItemKind.Overlay, child: leaf('overlay-generated', 10, 10) },
          { kind: LayoutItemKind.Overlay, key: 'item:0', child: leaf('overlay-explicit', 10, 10) },
        ],
      }),
    ]);
    const artifacts = compositeArtifacts(output);

    expect(artifacts.map(artifact => artifact.value.items.map(item => item.key))).toEqual([
      ['item:0:1', 'item:0'],
      ['item:0:1', 'item:0'],
      ['item:0:1', 'item:0'],
    ]);
  });

  it('记录 Flex 物理行、编写项目、平移边界和裁剪溢出', () => {
    const output = compile([
      createFlexLayout({
        size: { x: { kind: 'fixed', value: 25 }, y: { kind: 'fixed', value: 20 } },
        wrap: FlexLayoutWrap.Wrap,
        gap: { column: 6, row: 0 },
        overflow: LayoutOverflow.Clip,
        children: [
          {
            kind: LayoutItemKind.Flex,
            key: 'a',
            child: leaf('a', 20, 8, { x: -2, y: 1 }),
            basis: 10,
            min: 0,
            max: 10,
          },
          { kind: LayoutItemKind.Flex, key: 'b', child: leaf('b', 20, 8) },
        ],
      }),
    ]);
    const artifact = compositeArtifacts(output)[0] as FlexLayoutCompileArtifact;

    expect(artifact.value.kind).toBe('flex');
    expect(artifact.value.items.map(item => ({ key: item.key, sourceIndex: item.sourceIndex }))).toEqual([
      { key: 'a', sourceIndex: 0 },
      { key: 'b', sourceIndex: 1 },
    ]);
    expect(artifact.value.lines.map(line => line.itemKeys)).toEqual([['a'], ['b']]);
    const first = artifact.value.items[0];
    expect(first.slotBounds.width).toBe(10);
    expect(first.allocationBounds.width).toBe(20);
    expect(first.translation).toEqual({ x: 2, y: -1 });
    expect(output.scene.resources.clips).toHaveLength(1);
    expect(output.scene.primitives[0]).toMatchObject({ type: 'group', clipRef: output.scene.resources.clips[0].id });
  });

  it('以最终物理顺序记录反向和换行 Flex 行', () => {
    const output = compile([
      createFlexLayout({
        size: { x: { kind: 'fixed', value: 60 }, y: { kind: 'fixed', value: 50 } },
        direction: FlexLayoutDirection.RowReverse,
        wrap: FlexLayoutWrap.WrapReverse,
        gap: { column: 5, row: 5 },
        alignItems: LayoutAlignment.Start,
        children: ['a', 'b', 'c'].map(key => ({
          kind: LayoutItemKind.Flex,
          key,
          child: leaf(key, 30, 10),
          basis: 30,
          shrink: 0,
        })),
      }),
    ]);
    const artifact = compositeArtifacts(output)[0] as FlexLayoutCompileArtifact;

    expect(artifact.value.items.map(item => item.key)).toEqual(['a', 'b', 'c']);
    expect(artifact.value.lines.map(line => line.itemKeys)).toEqual([['c'], ['b'], ['a']]);
    expect(artifact.value.lines.map(line => line.bounds)).toEqual([
      { x: 0, y: 10, width: 60, height: 10 },
      { x: 0, y: 25, width: 60, height: 10 },
      { x: 0, y: 40, width: 60, height: 10 },
    ]);
  });

  it('记录 Grid 显式和隐式轨道几何以及已解析的项目跨度', () => {
    const output = compile([
      createGridLayout({
        columns: [{ kind: 'fixed', value: 10 }],
        implicitColumn: { kind: 'content', mode: 'natural' },
        children: [
          {
            kind: LayoutItemKind.Grid,
            key: 'cell',
            child: leaf('cell', 12, 6),
            column: { start: 1, span: 1 },
            row: { start: 0, span: 1 },
          },
        ],
      }),
    ]);
    const artifact = compositeArtifacts(output)[0] as GridLayoutCompileArtifact;

    expect(artifact.value.kind).toBe('grid');
    expect(artifact.value.columns).toEqual([
      { start: 0, size: 10 },
      { start: 10, size: 12 },
    ]);
    expect(artifact.value.rows).toHaveLength(1);
    expect(artifact.value.items[0]).toMatchObject({ column: 1, row: 0, columnSpan: 1, rowSpan: 1 });
  });

  it('按作者顺序记录 Overlay 项与定位锚点', () => {
    const output = compile([
      createOverlayLayout({
        size: { x: { kind: 'fixed', value: 20 }, y: { kind: 'fixed', value: 10 } },
        children: [
          { kind: LayoutItemKind.Overlay, key: 'a', child: leaf('a', 4, 4), zIndex: 2 },
          {
            kind: LayoutItemKind.Overlay,
            key: 'b',
            child: leaf('b', 4, 4),
            placement: { kind: OverlayPlacementKind.Positioned, at: { x: 50, y: 0 } },
            sizeParticipation: LayoutSizeParticipation.Exclude,
            zIndex: -1,
          },
          { kind: LayoutItemKind.Overlay, key: 'c', child: leaf('c', 4, 4), zIndex: 2 },
        ],
      }),
    ]);
    const artifact = compositeArtifacts(output)[0] as OverlayLayoutCompileArtifact;

    expect(artifact.value.items.map(item => item.key)).toEqual(['a', 'b', 'c']);
    expect(artifact.value.items[1]).toMatchObject({
      placement: 'positioned',
      position: { target: { x: 50, y: 0 }, slotAnchor: { x: 50, y: 0 } },
    });
  });

  it('记录槽位、分配与视觉边界，无需诊断', () => {
    const { output, warnings } = compileWithWarnings([
      createOverlayLayout({
        size: { x: { kind: 'fixed', value: 20 }, y: { kind: 'fixed', value: 20 } },
        padding: 2,
        overflow: LayoutOverflow.Clip,
        justifyItems: LayoutAlignment.Start,
        alignItems: LayoutAlignment.Start,
        children: [
          {
            kind: LayoutItemKind.Overlay,
            key: 'allocation-overflow',
            child: leaf('allocation-overflow', 25, 8),
          },
          {
            kind: LayoutItemKind.Overlay,
            key: 'visual-overflow',
            child: leaf('visual-overflow', 4, 4, { x: 0, y: 0 }, { visualX: 30, visualY: 2, visualSize: 4 }),
          },
        ],
      }),
    ]);
    const artifact = compositeArtifacts(output)[0] as OverlayLayoutCompileArtifact;
    const allocation = artifact.value.items.find(item => item.key === 'allocation-overflow');
    const visual = artifact.value.items.find(item => item.key === 'visual-overflow');

    expect(warnings).toEqual([]);
    expect(allocation).toMatchObject({
      marginBounds: { x: 2, y: 2, width: 16, height: 8 },
      slotBounds: { x: 2, y: 2, width: 16, height: 8 },
      allocationBounds: { x: 2, y: 2, width: 25, height: 8 },
      translation: { x: 2, y: 2 },
    });
    expect(visual?.visualBounds.x).toBeGreaterThan(20);
  });

  it('在有限父槽内保留空填充布局分配', () => {
    const inner = createGridLayout({
      columns: [{ kind: 'fixed', value: 10 }],
      size: { x: { kind: 'fill' }, y: { kind: 'fill' } },
    });
    const output = compile([
      createOverlayLayout({
        size: { x: { kind: 'fixed', value: 40 }, y: { kind: 'fixed', value: 20 } },
        children: [
          {
            kind: LayoutItemKind.Overlay,
            key: 'fill',
            child: inner,
            placement: {
              kind: OverlayPlacementKind.Positioned,
              at: { x: 0, y: 0 },
              self: 'top-left',
              width: 40,
              height: 20,
            },
            sizeParticipation: LayoutSizeParticipation.Exclude,
          },
        ],
      }),
    ]);
    const artifact = compositeArtifacts(output).find(value => value.type === 'grid') as GridLayoutCompileArtifact;

    expect(artifact.value).toEqual({
      kind: 'grid',
      container: {
        allocationBounds: { x: 0, y: 0, width: 40, height: 20 },
        contentBounds: { x: 0, y: 0, width: 40, height: 20 },
      },
      items: [],
      columns: [{ start: 0, size: 10 }],
      rows: [{ start: 0, size: 0 }],
      spacing: [
        { kind: 'distributed', axis: 'x', bounds: { x: 10, y: 0, width: 30, height: 20 } },
        { kind: 'distributed', axis: 'y', bounds: { x: 0, y: 0, width: 40, height: 20 } },
      ],
    });
  });

  it('将嵌套布局产物保留在独立出现和本地键空间中', () => {
    const inner = createOverlayLayout({
      size: { x: { kind: 'fixed', value: 10 }, y: { kind: 'fixed', value: 10 } },
      children: [{ kind: LayoutItemKind.Overlay, key: 'local', child: leaf('nested-leaf', 5, 5) }],
    });
    const output = compile([
      createFlexLayout({
        size: { x: { kind: 'fixed', value: 20 }, y: { kind: 'fixed', value: 10 } },
        children: [{ kind: LayoutItemKind.Flex, key: 'local', child: inner }],
      }),
    ]);
    const artifacts = compositeArtifacts(output);
    const flex = artifacts.find(artifact => artifact.type === 'flex') as FlexLayoutCompileArtifact;
    const overlay = artifacts.find(artifact => artifact.type === 'overlay') as OverlayLayoutCompileArtifact;

    expect(flex.value.items[0].key).toBe('local');
    expect(overlay.value.items[0].key).toBe('local');
    expect(flex.occurrence).not.toEqual(overlay.occurrence);
    expect(overlay.occurrence.expansionPath.some(segment => segment.kind === 'replay')).toBe(true);
  });

  it('OverlayLayout 对命名锚点、比例与局部坐标三类 self 支点均生成精确重合的 slotAnchor 产物', () => {
    const output = compile([
      createOverlayLayout({
        size: { x: { kind: 'fixed', value: 120 }, y: { kind: 'fixed', value: 80 } },
        padding: { top: 5, left: 10 },
        children: [
          {
            kind: LayoutItemKind.Overlay,
            key: 'anchor-self',
            child: leaf('anchor-self', 20, 10),
            placement: { kind: OverlayPlacementKind.Positioned, at: { x: 40, y: 20 }, self: 'bottom-right' },
          },
          {
            kind: LayoutItemKind.Overlay,
            key: 'fraction-self',
            child: leaf('fraction-self', 20, 10),
            placement: {
              kind: OverlayPlacementKind.Positioned,
              at: { x: 40, y: 20 },
              self: { kind: 'fraction', x: 0.25, y: 0.5 },
            },
          },
          {
            kind: LayoutItemKind.Overlay,
            key: 'position-self',
            child: leaf('position-self', 20, 10),
            placement: {
              kind: OverlayPlacementKind.Positioned,
              at: { x: 40, y: 20 },
              self: { kind: 'position', x: 6, y: -2 },
            },
            offset: { x: 3, y: 1 },
          },
        ],
      }),
    ]);
    const overlay = compositeArtifacts(output).find(
      artifact => artifact.type === 'overlay',
    ) as OverlayLayoutCompileArtifact;

    expect(overlay.value.items.map(item => (item.placement === 'positioned' ? item.slotBounds : null))).toEqual([
      { x: 30, y: 15, width: 20, height: 10 },
      { x: 45, y: 20, width: 20, height: 10 },
      { x: 47, y: 28, width: 20, height: 10 },
    ]);
    expect(overlay.value.items.map(item => (item.placement === 'positioned' ? item.position : null))).toEqual([
      { target: { x: 50, y: 25 }, slotAnchor: { x: 50, y: 25 } },
      { target: { x: 50, y: 25 }, slotAnchor: { x: 50, y: 25 } },
      { target: { x: 53, y: 26 }, slotAnchor: { x: 53, y: 26 } },
    ]);
  });

  it('OverlayLayout 对齐子项的 offset 同步反映在 slotBounds 与 marginBounds 中', () => {
    const output = compile([
      createOverlayLayout({
        padding: 10,
        children: [
          {
            kind: LayoutItemKind.Overlay,
            key: 'card',
            child: leaf('card', 100, 40),
          },
          {
            kind: LayoutItemKind.Overlay,
            key: 'badge',
            child: leaf('badge', 20, 20),
            justifySelf: LayoutAlignment.End,
            alignSelf: LayoutAlignment.Start,
            margin: 2,
            offset: { x: 10, y: -10 },
            sizeParticipation: LayoutSizeParticipation.Exclude,
          },
        ],
      }),
    ]);
    const overlay = compositeArtifacts(output).find(
      artifact => artifact.type === 'overlay',
    ) as OverlayLayoutCompileArtifact;
    const badge = overlay.value.items.find(item => item.key === 'badge');

    expect(overlay.value.container).toEqual({
      allocationBounds: { x: 0, y: 0, width: 120, height: 60 },
      contentBounds: { x: 10, y: 10, width: 100, height: 40 },
    });
    expect(badge).toMatchObject({
      placement: 'aligned',
      slotBounds: { x: 98, y: 2, width: 20, height: 20 },
      marginBounds: { x: 96, y: 0, width: 24, height: 24 },
      allocationBounds: { x: 98, y: 2, width: 20, height: 20 },
      translation: { x: 98, y: 2 },
    });
  });

  it('关闭 shouldCaptureArtifacts 且无 guides 时四个布局省略 artifact 且场景与基线保持一致', () => {
    const samples = [
      {
        definition: overlayLayoutDefinition,
        ir: createOverlayLayout({
          size: { x: { kind: 'fixed', value: 80 }, y: { kind: 'fixed', value: 40 } },
          children: [
            {
              kind: LayoutItemKind.Overlay,
              key: 'a',
              child: leaf('a', 20, 10, { x: 0, y: 0 }, { firstBaseline: 8, lastBaseline: 8 }),
            },
          ],
        }),
      },
      {
        definition: flexLayoutDefinition,
        ir: createFlexLayout({
          gap: 6,
          children: [
            {
              kind: LayoutItemKind.Flex,
              key: 'a',
              child: leaf('a', 20, 10, { x: 0, y: 0 }, { firstBaseline: 7, lastBaseline: 7 }),
            },
            { kind: LayoutItemKind.Flex, key: 'b', child: leaf('b', 16, 12) },
          ],
        }),
      },
      {
        definition: gridLayoutDefinition,
        ir: createGridLayout({
          columns: [{ kind: 'fixed', value: 24 }],
          children: [
            {
              kind: LayoutItemKind.Grid,
              key: 'a',
              child: leaf('a', 20, 10, { x: 0, y: 0 }, { firstBaseline: 6, lastBaseline: 6 }),
            },
          ],
        }),
      },
      {
        definition: trackLayoutDefinition,
        ir: createTrackLayout({
          tracks: [{ size: { kind: 'content', mode: 'natural' } }],
          children: [
            {
              kind: LayoutItemKind.Track,
              key: 'a',
              slots: [leaf('a', 20, 10, { x: 0, y: 0 }, { firstBaseline: 7, lastBaseline: 7 })],
            },
          ],
        }),
      },
    ] as const;

    for (const sample of samples) {
      let visualReads = 0;
      const observedArtifacts: Array<unknown> = [];
      const observedHasArtifactKey: Array<boolean> = [];
      const observedBounds: Array<unknown> = [];
      const observedGuides: Array<unknown> = [];
      const wrapped = {
        ...sample.definition,
        compose: (node: never, selected: CompositeLayout<never>, context: CompositeOutputContext<never>) => {
          const measure = vi.spyOn(context, 'measureVisualBounds');
          const result = sample.definition.compose(node, selected, context);
          visualReads += measure.mock.calls.length;
          measure.mockRestore();
          const layout: CompositeLayout<unknown> = selected;
          {
            observedArtifacts.push(result.artifact);
            observedHasArtifactKey.push('artifact' in result);
            observedBounds.push(layout.allocationBounds);
            observedGuides.push(layout.alignmentGuides);
          }
          return result;
        },
      };
      const scene: IRScene = {
        type: 'scene',
        version: 1,
        children: [sample.ir],
      };
      const options = { composites: [ArtifactLeafDefinition, wrapped] };

      const off = compileTestResult(scene, options);
      expect(off.artifacts).toBeUndefined();
      expect(visualReads).toBe(0);
      expect(observedArtifacts).toEqual([undefined]);
      expect(observedHasArtifactKey).toEqual([false]);
      const offBounds = observedBounds[0];
      const offGuides = observedGuides[0];
      expect(offGuides).toBeDefined();

      observedArtifacts.length = 0;
      observedHasArtifactKey.length = 0;
      observedBounds.length = 0;
      observedGuides.length = 0;
      const on = compileTestResultWithArtifacts(scene, options);
      expect(visualReads).toBeGreaterThan(0);
      expect(observedArtifacts[0]).toBeDefined();
      expect(observedHasArtifactKey).toEqual([true]);
      expect(observedBounds[0]).toEqual(offBounds);
      expect(observedGuides[0]).toEqual(offGuides);
      expect(off.scene).toEqual(on.scene);
    }
  });

  it('paintOnly 祖先 Scope 下开启产物收集时，四类 Layout 容器均不产出 artifact', () => {
    const cases = [
      {
        definition: flexLayoutDefinition,
        ir: createFlexLayout({
          children: [{ kind: LayoutItemKind.Flex, key: 'a', child: leaf('a', 20, 10) }],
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
        definition: overlayLayoutDefinition,
        ir: createOverlayLayout({
          size: { x: { kind: 'fixed', value: 30 }, y: { kind: 'fixed', value: 20 } },
          children: [{ kind: LayoutItemKind.Overlay, key: 'a', child: leaf('a', 20, 10) }],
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
      const scene: IRScene = {
        type: 'scene',
        version: 1,
        children: [{ type: 'scope', paintOnly: true, children: [entry.ir] }],
      };
      const result = compileTestResultWithArtifacts(scene, {
        composites: [ArtifactLeafDefinition, entry.definition],
      });
      expect(result.artifacts).toEqual([]);
    }
  });
});
