import type { AnyCompositeDefinition, CompositeLayout, IRChild, LayoutProposal } from '@retikz/core';
import { CompositeBaseSchema, defineComposite } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { intrinsicLayoutProposal } from '@retikz/layout';
import { describe, expect, it } from 'vitest';
import { boolean, literal } from 'zod';

import { arrayDefinition, mapDefinition } from '../../src/collection';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneCellBounds, sceneNodeBounds, sceneNodes } from '../helpers/scene-geometry';

const cell = (id: string, width: number, height: number) => ({
  id,
  content: {
    type: 'node' as const,
    position: [0, 0] as [number, number],
    style: { fill: 'none', stroke: 'none' },
    layout: { minimumSize: { width, height }, padding: 0, margin: 0 },
  },
});

const compile = (
  child: IRChild,
  proposal: LayoutProposal = intrinsicLayoutProposal('natural'),
  extra: Array<AnyCompositeDefinition> = [],
  customArrayDefinition = arrayDefinition,
) => {
  const { observed, output } = compileWithLayoutHarness(
    child,
    { composites: [customArrayDefinition, mapDefinition, ...extra], clips: [pathClipDefinition], padding: 0 },
    { proposal },
  );
  return { scene: output, observed };
};

const customForeign = defineComposite({
  namespace: 'cell-test',
  type: 'foreign',
  schema: CompositeBaseSchema.extend({
    namespace: literal('cell-test'),
    type: literal('foreign'),
    reject: boolean().default(false),
  }),
  prepare: node => node,
  layout: (node, context) => {
    if (node.reject) throw new Error('foreign child rejected content');
    const bounds = { x: -12, y: 6, width: 20, height: 10 };
    if (context.kind === 'contribution') {
      const { axis } = context;
      return {
        kind: 'contribution',
        contribution:
          axis === 'x' ? { axis, width: 20 } : axis === 'y' ? { axis, height: 10 } : { axis, width: 20, height: 10 },
      };
    }
    return { kind: 'layout', layout: { allocationBounds: bounds, outputInput: bounds } };
  },
  compose: (_, { outputInput: bounds }: CompositeLayout<{ x: number; y: number; width: number; height: number }>) => ({
    children: [
      {
        type: 'node',
        id: 'foreign-content',
        position: [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2],
        layout: {
          width: bounds.width,
          minimumSize: { width: bounds.width, height: bounds.height },
          padding: 0,
          margin: 0,
        },
      },
    ],
  }),
});

describe('Array / Map 布局分配与父约束契约', () => {
  it.each(['row', 'column'] as const)('%s 方向按单元格自身内容与填充确定尺寸', direction => {
    const result = compile({
      namespace: 'standard',
      type: 'array',
      items: [cell('a', 20, 10), cell('b', 40, 10)],
      layout: { direction, gap: 2 },
      defaultCell: { layout: { width: 'content', height: 20, padding: 4 } },
    });
    expect(sceneCellBounds(result.scene.scene)).toEqual(
      direction === 'row'
        ? [
            { x: 0, y: 0, width: 28, height: 20 },
            { x: 30, y: 0, width: 48, height: 20 },
          ]
        : [
            { x: 0, y: 0, width: 28, height: 20 },
            { x: 0, y: 22, width: 48, height: 20 },
          ],
    );
    expect(result.observed.allocationBounds).toEqual(
      direction === 'row' ? { x: 0, y: 0, width: 78, height: 20 } : { x: 0, y: 0, width: 48, height: 42 },
    );
  });

  it('单格 auto/固定/content 宽度覆盖整体策略，且索引数据单元保留各自内容宽度', () => {
    const mixed = compile({
      namespace: 'standard',
      type: 'array',
      items: [
        cell('a', 20, 10),
        { ...cell('b', 40, 10), layout: { width: 'auto' } },
        { ...cell('c', 60, 10), layout: { width: 10 } },
      ],
      layout: { gap: 2 },
      defaultCell: { layout: { width: 'content', height: 20, padding: 0 } },
    });
    expect(sceneCellBounds(mixed.scene.scene)).toEqual([
      { x: 0, y: 0, width: 20, height: 20 },
      { x: 22, y: 0, width: 40, height: 20 },
      { x: 64, y: 0, width: 10, height: 20 },
    ]);

    const contentOverride = compile({
      namespace: 'standard',
      type: 'array',
      items: [{ ...cell('a', 20, 10), layout: { width: 'content' } }, cell('b', 40, 10)],
      layout: { gap: 2 },
      defaultCell: { layout: { width: 'auto', height: 20, padding: 0 } },
    });
    expect(sceneCellBounds(contentOverride.scene.scene).map(bounds => bounds.width)).toEqual([20, 40]);

    const indexed = compile({
      namespace: 'standard',
      type: 'array',
      id: 'values',
      cellIdMode: 'index',
      data: ['A', 'longer'],
      index: { position: 'after' },
      layout: { gap: 2 },
      defaultCell: { layout: { width: 'content', padding: 4 } },
    });
    const cells = sceneCellBounds(indexed.scene.scene);
    expect(cells[0].width).toBeLessThan(cells[1].width);
    expect(cells[1].x).toBeCloseTo(cells[0].width + 2);
    expect(indexed.observed.allocationBounds.width).toBeCloseTo(cells[0].width + cells[1].width + 2, 1);
  });

  it('仅在 cellIdMode="string" 时发布字符串单元格标识', () => {
    const base = { namespace: 'standard', type: 'array', items: ['A', 'A'] };
    expect(sceneNodes(compile(base).scene.scene).filter(node => node.id !== undefined)).toHaveLength(0);
    expect(
      sceneNodes(compile({ ...base, items: ['A', 'B'], cellIdMode: 'string' }).scene.scene)
        .filter(node => node.id !== undefined)
        .map(node => node.id),
    ).toEqual(['A', 'B']);
  });

  it.each(['row', 'column'] as const)('%s 方向索引条放置于两侧且不改变单元格尺寸', direction => {
    const base = {
      namespace: 'standard',
      type: 'array',
      items: [cell('a', 40, 20), cell('b', 40, 20)],
      layout: { direction, gap: 6 },
      defaultCell: { layout: { width: 40, height: 20, padding: 0 } },
    };
    const before = compile({ ...base, index: { position: 'before', style: { font: { size: 24 } } } });
    const after = compile({ ...base, index: { position: 'after', style: { font: { size: 24 } } } });
    const hidden = compile({ ...base, index: false });
    const bounds = (result: ReturnType<typeof compile>) => sceneCellBounds(result.scene.scene);

    expect(before.observed.slotSize).toEqual(after.observed.slotSize);
    const axis = direction === 'row' ? 'y' : 'x';
    expect(bounds(before)[0][axis]).toBeGreaterThan(6);
    expect(bounds(after)[0][axis]).toBe(0);
    expect(bounds(after)).toEqual(bounds(hidden));
    expect(bounds(before).every(rect => rect.width === 40 && rect.height === 20)).toBe(true);

    const dimension = direction === 'row' ? 'height' : 'width';
    expect(after.observed.slotSize[dimension]).toBeGreaterThan(hidden.observed.slotSize[dimension]);
    expect(compile({ ...base, index: { style: { font: { size: 48 } } } }).observed.slotSize[dimension]).toBeGreaterThan(
      before.observed.slotSize[dimension],
    );
  });

  it.each(['row', 'column'] as const)('%s Array 应用单格尺寸与自动覆盖，不修改源对象', direction => {
    const source = {
      namespace: 'standard',
      type: 'array',
      items: [
        { ...cell('a', 80, 60), layout: { width: 8, height: 10 } },
        { ...cell('b', 40, 10), layout: { width: 'auto' } },
        cell('c', 70, 80),
      ],
      layout: { direction },
      defaultCell: { layout: { width: 30, height: 20, padding: 0 } },
    };
    const before = JSON.stringify(source);
    const result = compile(source);
    expect(sceneCellBounds(result.scene.scene)).toEqual(
      direction === 'row'
        ? [
            { x: 0, y: 0, width: 8, height: 10 },
            { x: 10, y: 0, width: 40, height: 20 },
            { x: 52, y: 0, width: 30, height: 20 },
          ]
        : [
            { x: 0, y: 0, width: 8, height: 10 },
            { x: 0, y: 12, width: 40, height: 20 },
            { x: 0, y: 34, width: 30, height: 20 },
          ],
    );
    expect(JSON.stringify(source)).toBe(before);
  });

  it('Map 应用整体/角色/单格尺寸、分列最大宽与每行高，并支持零间距空结构', () => {
    const overridden = compile({
      namespace: 'standard',
      type: 'map',
      entries: [
        { key: { ...cell('a', 80, 60), layout: { width: 5, height: 7 } }, value: cell('b', 80, 60) },
        { key: cell('c', 80, 60), value: { ...cell('d', 70, 60), layout: { width: 'auto', height: 9 } } },
      ],
      defaultCell: {
        layout: { width: 30, height: 20, padding: 0 },
        key: { layout: { width: 10 } },
        value: { layout: { width: 50, height: 25 } },
      },
    });
    expect(sceneCellBounds(overridden.scene.scene)).toEqual([
      { x: 0, y: 0, width: 5, height: 7 },
      { x: 12, y: 0, width: 50, height: 25 },
      { x: 0, y: 27, width: 10, height: 20 },
      { x: 12, y: 27, width: 70, height: 9 },
    ]);

    expect(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [cell('a', 20, 10), cell('b', 30, 20)],
      }).observed.allocationBounds,
    ).toEqual({ x: 0, y: 0, width: 94, height: 36 });

    expect(
      compile({
        namespace: 'standard',
        type: 'map',
        entries: [
          { key: cell('a', 20, 10), value: cell('b', 30, 20) },
          { key: cell('c', 40, 10), value: cell('d', 10, 10) },
        ],
      }).observed.allocationBounds,
    ).toEqual({ x: 0, y: 0, width: 104, height: 64 });

    expect(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [cell('a', 20, 10), cell('b', 30, 20)],
        layout: { direction: 'column', gap: 0 },
        defaultCell: { layout: { padding: 0 } },
      }).observed.allocationBounds,
    ).toEqual({ x: 0, y: 0, width: 30, height: 40 });

    for (const empty of [
      { namespace: 'standard', type: 'array', items: [], index: { position: 'after', start: 100 } },
      { namespace: 'standard', type: 'map', entries: [] },
    ]) {
      expect(compile(empty).observed.allocationBounds).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    }
  });

  it('Array 与 Map 在充足父分配下不拉伸单元格，不足父分配时拒绝编译', () => {
    const arraySource = { namespace: 'standard', type: 'array', items: [cell('a', 20, 10)] };
    const mapSource = {
      namespace: 'standard',
      type: 'map',
      entries: [{ key: cell('k', 20, 10), value: cell('v', 30, 10) }],
    };

    const arrayRange = compile(arraySource, {
      x: { kind: 'range', min: 100, max: 120 },
      y: { kind: 'range', min: 60, max: 80 },
    });
    expect(arrayRange.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 100, height: 60 });
    expect(sceneCellBounds(arrayRange.scene.scene)[0]).toEqual({ x: 0, y: 0, width: 36, height: 26 });

    const mapExact = compile(mapSource, { x: { kind: 'exact', value: 160 }, y: { kind: 'exact', value: 80 } });
    expect(mapExact.observed.allocationBounds).toEqual({ x: 0, y: 0, width: 160, height: 80 });
    expect(sceneCellBounds(mapExact.scene.scene)[0]).toEqual({ x: 0, y: 0, width: 36, height: 26 });

    expect(() => compile(arraySource, { x: { kind: 'exact', value: 10 }, y: { kind: 'exact', value: 80 } })).toThrow();
    expect(() =>
      compile(arraySource, { x: { kind: 'range', min: 0, max: 5 }, y: { kind: 'intrinsic', mode: 'natural' } }),
    ).toThrow();
    expect(() => compile(mapSource, { x: { kind: 'exact', value: 20 }, y: { kind: 'exact', value: 80 } })).toThrow();

    expect(
      compile({
        namespace: 'standard',
        type: 'array',
        items: [cell('a', 20, 10)],
        defaultCell: { layout: { width: 1, height: 0 } },
      }).observed.allocationBounds,
    ).toEqual({ x: 0, y: 0, width: 1, height: 0 });
  });

  it('居中带负原点的第三方复合内容，传播第三方错误并保留标签溢出在父分配之外', () => {
    const result = compile(
      {
        namespace: 'standard',
        type: 'array',
        items: [{ id: 'cell', content: { namespace: 'cell-test', type: 'foreign' } }],
        defaultCell: { layout: { width: 60, height: 50 } },
      },
      intrinsicLayoutProposal('natural'),
      [customForeign],
    );
    expect(sceneNodeBounds(result.scene.scene, 'foreign-content')).toEqual({ x: 20, y: 20, width: 20, height: 10 });
    expect(sceneCellBounds(result.scene.scene)[0]).toEqual({ x: 0, y: 0, width: 60, height: 50 });

    const failing = {
      namespace: 'standard',
      type: 'array',
      items: [{ content: { namespace: 'cell-test', type: 'foreign', reject: true } }],
    };
    expect(() => compile(failing, intrinsicLayoutProposal('natural'), [customForeign])).toThrow(
      /foreign child rejected/,
    );
    expect(() => compile(failing)).toThrow();

    const labelledBase = { namespace: 'standard', type: 'array', index: true, items: [cell('a', 40, 20)] };
    const before = compile(labelledBase);
    const after = compile({ ...labelledBase, label: { text: 'a very long title outside allocation', distance: 30 } });
    expect(after.observed.allocationBounds).toEqual(before.observed.allocationBounds);
    expect(after.scene.scene.layout.height).toBeGreaterThan(before.scene.scene.layout.height);
  });

  it('每个 Array 回调仅测量每个固定单元内容一次', () => {
    let calls = 0;
    const callsPerArray: Array<number> = [];
    const customArrayDefinition: typeof arrayDefinition = {
      ...arrayDefinition,
      layout: (node, request, context) => {
        const before = calls;
        const result = arrayDefinition.layout(node, request, context);
        callsPerArray.push(calls - before);
        return result;
      },
    };
    const measured = defineComposite({
      namespace: 'cell-test',
      type: 'measured',
      schema: CompositeBaseSchema.extend({ namespace: literal('cell-test'), type: literal('measured') }),
      prepare: () => undefined,
      layout: (_node, context) => {
        calls++;
        expect(context.proposal.x.kind).toBe('intrinsic');
        expect(context.proposal.y.kind).toBe('intrinsic');
        const geometry = { allocationBounds: { x: 0, y: 0, width: 80, height: 40 } };
        if (context.kind === 'contribution') {
          const { axis } = context;
          return {
            kind: 'contribution',
            contribution:
              axis === 'x'
                ? { axis, width: 80 }
                : axis === 'y'
                  ? { axis, height: 40 }
                  : { axis, width: 80, height: 40 },
          };
        }
        return { kind: 'layout', layout: { ...geometry, outputInput: undefined } };
      },
      compose: () => ({ children: [] }),
    });

    compile(
      {
        namespace: 'standard',
        type: 'array',
        items: Array.from({ length: 6 }, () => ({ content: { namespace: 'cell-test', type: 'measured' } })),
        defaultCell: { layout: { width: 10, height: 10 } },
      },
      intrinsicLayoutProposal('natural'),
      [measured],
      customArrayDefinition,
    );

    expect(callsPerArray.length).toBeGreaterThan(0);
    expect(callsPerArray.every(count => count === 6)).toBe(true);
  });
});
