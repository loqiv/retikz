import type { IRChild, LayoutProposal, Scene } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import type { BoundsRect } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { arrayDefinition, mapDefinition } from '../../src/collection';
import { stackDefinition } from '../../src/collection/stack';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneCellBounds, sceneNodes } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const base = { namespace: 'standard', type: 'stack' } as const;

const compile = (child: IRChild) => {
  const options = {
    composites: [stackDefinition, arrayDefinition, mapDefinition],
    clips: [pathClipDefinition],
    padding: 0,
  };
  return 'namespace' in child
    ? compileMeasured(child, options)
    : compileTestResult({ version: 1, type: 'scene', children: [child] }, options);
};

const containerBounds = (result: { scene: Scene; allocationBounds?: BoundsRect }) =>
  result.allocationBounds ?? result.scene.layout;

describe('Stack 编译、三边开放边框与四向操作箭头契约', () => {
  it('父布局额外空间不拉伸单元或开放边框，过小提案失败', () => {
    const probe = (proposal: LayoutProposal) =>
      compileWithLayoutHarness(
        {
          ...base,
          items: [{ id: 'a' }],
          border: { meta: { outline: true } },
          defaultCell: { layout: { width: 20, height: 10 } },
        },
        { composites: [stackDefinition], clips: [pathClipDefinition], padding: 0 },
        { proposal },
      );

    for (const proposal of [
      { x: { kind: 'exact', value: 100 }, y: { kind: 'exact', value: 80 } },
      { x: { kind: 'range', min: 100, max: 120 }, y: { kind: 'range', min: 80, max: 90 } },
    ] satisfies Array<LayoutProposal>) {
      const { output, observed } = probe(proposal);
      expect(observed.allocationBounds).toEqual({ x: 0, y: 0, width: 100, height: 80 });
      expect(sceneCellBounds(output.scene)).toEqual([{ x: 8, y: 8, width: 20, height: 10 }]);
      const outline = leafPrimitives(output.scene.primitives).find(p => p.type === 'path' && p.meta?.outline === true);
      if (outline?.type !== 'path') throw new Error('Missing Stack border');
      expect(outline.commands.at(-1)).toEqual({ kind: 'line', to: [36, 0] });
    }
    expect(() => probe({ x: { kind: 'exact', value: 10 }, y: { kind: 'exact', value: 80 } })).toThrow();
  });

  it.each([
    [
      'up',
      [
        { x: 8, y: 36, width: 30, height: 20 },
        { x: 8, y: 8, width: 30, height: 20 },
      ],
    ],
    [
      'down',
      [
        { x: 8, y: 8, width: 30, height: 20 },
        { x: 8, y: 36, width: 30, height: 20 },
      ],
    ],
    [
      'left',
      [
        { x: 46, y: 8, width: 30, height: 20 },
        { x: 8, y: 8, width: 30, height: 20 },
      ],
    ],
    [
      'right',
      [
        { x: 8, y: 8, width: 30, height: 20 },
        { x: 46, y: 8, width: 30, height: 20 },
      ],
    ],
  ] as const)('%s 方向栈顶朝向开放端且保持元素顺序', (direction, expected) => {
    const result = compile({
      ...base,
      items: [{ id: 'bottom' }, { id: 'top' }],
      layout: { direction },
      defaultCell: { layout: { width: 30, height: 20 } },
    });
    expect(sceneCellBounds(result.scene)).toEqual(expected);
  });

  it('主轴保留各格独立尺寸，交叉轴 auto 填满且固定小格居中，空栈与骨架行为正确', () => {
    const mixed = compile({
      ...base,
      border: false,
      padding: 0,
      items: [
        { id: 'a', layout: { width: 40, height: 10 } },
        { id: 'b', layout: { width: 20, height: 30 } },
        { id: 'c' },
      ],
      layout: { direction: 'down' },
    });
    expect(sceneCellBounds(mixed.scene)).toEqual([
      { x: 0, y: 0, width: 40, height: 10 },
      { x: 10, y: 18, width: 20, height: 30 },
      { x: 0, y: 56, width: 40, height: 16 },
    ]);

    const empty = compile({ ...base, items: [] });
    expect(containerBounds(empty)).toEqual({ x: 0, y: 0, width: 16, height: 16 });
    expect(textsOf(empty.scene.primitives)).toHaveLength(0);
    expect(containerBounds(compile({ ...base, items: [], border: false, padding: 0 }))).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });

    const props = { ...base, defaultCell: { layout: { width: 32, height: 24 } } };
    expect(compile({ ...props, skeleton: { labels: ['A', ''] } }).scene).toEqual(
      compile({ ...props, items: ['A', {}] }).scene,
    );
  });

  it('三边开放边框隐藏后保留留白，支持外部连接、局部命名空间与嵌套零留白', () => {
    const borderProps = {
      ...base,
      items: [{}],
      padding: { left: 1, right: 3, top: 5, bottom: 7 },
      defaultCell: { layout: { width: 20, height: 10 } },
    };
    const bordered = compile({ ...borderProps, border: { meta: { outline: true } } });
    const outline = leafPrimitives(bordered.scene.primitives).find(p => p.type === 'path' && p.meta?.outline === true);
    if (outline?.type !== 'path') throw new Error('Missing outline');
    expect(outline.commands).toEqual([
      { kind: 'move', to: [0, 0] },
      { kind: 'line', to: [0, 22] },
      { kind: 'line', to: [24, 22] },
      { kind: 'line', to: [24, 0] },
    ]);
    expect(containerBounds(compile({ ...borderProps, border: false }))).toEqual(containerBounds(bordered));

    const external = compile({
      type: 'scope',
      children: [
        {
          ...base,
          id: 'root',
          border: { style: { stroke: 'red' } },
          items: [{ id: 'target' }],
          transforms: [{ kind: 'translate', x: 7, y: 11 }],
          defaultCell: { layout: { width: 20, height: 10 } },
        },
        {
          type: 'path',
          meta: { external: true },
          children: [
            { type: 'step', kind: 'move', to: [70, 24] },
            { type: 'step', kind: 'line', to: { id: 'target', anchor: 'right' } },
          ],
        },
        {
          ...base,
          id: 'local',
          localNamespace: true,
          items: [{ id: 'target' }],
          transforms: [{ kind: 'translate', x: 100, y: 0 }],
        },
      ],
    });
    const path = leafPrimitives(external.scene.primitives).find(p => p.type === 'path' && p.meta?.external === true);
    if (path?.type !== 'path') throw new Error('Missing external path');
    expect(path.commands.at(-1)).toEqual({ kind: 'line', to: [35, 24] });
    expect(sceneNodes(external.scene).filter(node => node.id === 'target')).toHaveLength(2);

    const child = { ...base, items: ['A'], defaultCell: { layout: { width: 20, height: 10 } } };
    const nested = compile({ namespace: 'standard', type: 'array', items: [{ id: 'outer', content: child }] });
    const explicit = compile({
      namespace: 'standard',
      type: 'array',
      items: [{ id: 'outer', content: child, layout: { padding: 5 } }],
    });
    const outer = sceneCellBounds(nested.scene)[0];
    expect(outer.width).toBeGreaterThanOrEqual(containerBounds(compile(child)).width);
    expect(sceneCellBounds(explicit.scene)[0].width - outer.width).toBe(10);
  });

  it.each([
    [
      'up',
      [
        [-15, -32],
        [9, -32],
        [9, -8],
      ],
      [
        [27, -8],
        [27, -32],
        [51, -32],
      ],
    ],
    [
      'down',
      [
        [51, 58],
        [27, 58],
        [27, 34],
      ],
      [
        [9, 34],
        [9, 58],
        [-15, 58],
      ],
    ],
    [
      'right',
      [
        [68, -17.5],
        [68, 6.5],
        [44, 6.5],
      ],
      [
        [44, 19.5],
        [68, 19.5],
        [68, 43.5],
      ],
    ],
    [
      'left',
      [
        [-32, 43.5],
        [-32, 19.5],
        [-8, 19.5],
      ],
      [
        [-8, 6.5],
        [-32, 6.5],
        [-32, -17.5],
      ],
    ],
  ] as const)('%s 方向入栈/出栈折线箭头及 reverseArrows 与手写 Core 路径等价', (direction, incoming, outgoing) => {
    const source = {
      ...base,
      items: [{ id: 'cell' }],
      layout: { direction },
      defaultCell: { layout: { width: 20, height: 10 } },
    };
    const actual = compile({ ...source, arrow: { input: true, output: true } });
    const disabled = compile({ ...source, arrow: { input: false, output: false } });
    const path = (points: ReadonlyArray<readonly [number, number]>) => ({
      type: 'path' as const,
      style: { stroke: 'currentColor' as const, strokeWidth: 1, fill: 'none' as const },
      arrow: { end: {} },
      children: points.map((point, index) => ({
        type: 'step' as const,
        kind: index === 0 ? ('move' as const) : ('line' as const),
        to: [point[0], point[1]] as [number, number],
      })),
    });
    const expected = compile({
      type: 'scope',
      children: [{ ...source, arrow: { input: false, output: false } }, path(incoming), path(outgoing)],
    });
    expect(leafPrimitives(actual.scene.primitives).filter(p => p.type === 'path')).toEqual(
      leafPrimitives(expected.scene.primitives).filter(p => p.type === 'path'),
    );
    expect(containerBounds(actual)).toEqual(containerBounds(disabled));

    const swapped = compile({
      ...source,
      layout: { ...source.layout, reverseArrows: true },
      arrow: { input: true, output: true },
    });
    const swappedExpected = compile({
      type: 'scope',
      children: [source, path([...outgoing].reverse()), path([...incoming].reverse())],
    });
    expect(leafPrimitives(swapped.scene.primitives).filter(p => p.type === 'path')).toEqual(
      leafPrimitives(swappedExpected.scene.primitives).filter(p => p.type === 'path'),
    );
    expect(sceneCellBounds(swapped.scene)).toEqual(sceneCellBounds(actual.scene));
  });
});
