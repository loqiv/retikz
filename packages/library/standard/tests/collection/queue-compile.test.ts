import type { IRChild, LayoutProposal, Scene } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import type { BoundsRect } from '@retikz/math';
import { describe, expect, it } from 'vitest';

import { arrayDefinition, mapDefinition } from '../../src/collection';
import { queueDefinition } from '../../src/collection/queue';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneCellBounds } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const base = { namespace: 'standard', type: 'queue' } as const;

const compile = (child: IRChild) => {
  const options = {
    composites: [queueDefinition, arrayDefinition, mapDefinition],
    clips: [pathClipDefinition],
    padding: 0,
  };
  return 'namespace' in child
    ? compileMeasured(child, options)
    : compileTestResult({ version: 1, type: 'scene', children: [child] }, options);
};

const containerBounds = (result: { scene: Scene; allocationBounds?: BoundsRect }) =>
  result.allocationBounds ?? result.scene.layout;

describe('Queue 编译、开放双边边框与四向操作箭头契约', () => {
  it.each([
    ['right', [8, 8, 46, 8]],
    ['left', [46, 8, 8, 8]],
    ['down', [8, 8, 8, 36]],
    ['up', [8, 36, 8, 8]],
  ] as const)('%s 方向保持队首在前、队尾在后', (direction, coords) => {
    const result = compile({
      ...base,
      items: [{ id: 'front' }, { id: 'back' }],
      layout: { direction },
      defaultCell: { layout: { width: 30, height: 20 } },
    });
    expect(sceneCellBounds(result.scene)).toEqual([
      { x: coords[0], y: coords[1], width: 30, height: 20 },
      { x: coords[2], y: coords[3], width: 30, height: 20 },
    ]);
  });

  it.each(['right', 'left', 'up', 'down'] as const)('%s 边框仅绘制两条平行开放边，隐藏边框保留 padding', direction => {
    const props = {
      ...base,
      items: [{}],
      padding: { left: 1, right: 3, top: 5, bottom: 7 },
      layout: { direction },
      defaultCell: { layout: { width: 20, height: 10 } },
    };
    const result = compile({ ...props, border: { meta: { outline: true } } });
    const border = leafPrimitives(result.scene.primitives).find(p => p.type === 'path' && p.meta?.outline === true);
    if (border?.type !== 'path') throw new Error('Missing outline');
    const horizontal = direction === 'right' || direction === 'left';
    expect(border.commands).toEqual(
      horizontal
        ? [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [24, 0] },
            { kind: 'move', to: [0, 22] },
            { kind: 'line', to: [24, 22] },
          ]
        : [
            { kind: 'move', to: [0, 0] },
            { kind: 'line', to: [0, 22] },
            { kind: 'move', to: [24, 0] },
            { kind: 'line', to: [24, 22] },
          ],
    );
    expect(containerBounds(compile({ ...props, border: false }))).toEqual(containerBounds(result));
  });

  it('主轴保留各格独立尺寸，交叉轴 auto 填满且固定小格居中，骨架与显式项等价', () => {
    const result = compile({
      ...base,
      padding: 0,
      border: false,
      items: [
        { id: 'a', layout: { width: 10, height: 40 } },
        { id: 'b', layout: { width: 30, height: 20 } },
        { id: 'c' },
      ],
    });
    expect(sceneCellBounds(result.scene)).toEqual([
      { x: 0, y: 0, width: 10, height: 40 },
      { x: 18, y: 10, width: 30, height: 20 },
      { x: 56, y: 0, width: 16, height: 40 },
    ]);

    expect(compile({ ...base, skeleton: { labels: ['A', ''] } }).scene).toEqual(
      compile({ ...base, items: ['A', {}] }).scene,
    );
  });

  it('空队列保留 padding 尺寸，单格双箭头不撑大分配，嵌套与局部命名空间正常工作', () => {
    const empty = compile({ ...base, items: [], arrow: { input: true, output: true } });
    expect(containerBounds(empty)).toEqual({ x: 0, y: 0, width: 16, height: 16 });
    expect(textsOf(empty.scene.primitives)).toHaveLength(0);
    expect(containerBounds(compile({ ...base, items: [], padding: 0, border: false }))).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });

    const single = compile({
      ...base,
      items: [{ id: 'only' }],
      arrow: { input: true, output: true },
      defaultCell: { layout: { width: 30, height: 20 } },
    });
    expect(containerBounds(single)).toEqual({ x: 0, y: 0, width: 46, height: 36 });

    const external = compile({
      type: 'scope',
      children: [
        {
          ...base,
          id: 'q',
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
    if (path?.type !== 'path') throw new Error('Missing connection');
    expect(path.commands.at(-1)).toEqual({ kind: 'line', to: [35, 24] });
    expect(sceneCellBounds(external.scene)).toHaveLength(2);

    const child = { ...base, items: ['A'], defaultCell: { layout: { width: 20, height: 10 } } };
    const nested = compile({ namespace: 'standard', type: 'array', items: [{ id: 'outer', content: child }] });
    const explicit = compile({
      namespace: 'standard',
      type: 'array',
      items: [{ id: 'outer', content: child, layout: { padding: 5 } }],
    });
    expect(sceneCellBounds(explicit.scene)[0].width - sceneCellBounds(nested.scene)[0].width).toBe(10);
  });

  it('父布局额外空间不拉伸单元或开放边框，过小提案失败', () => {
    const probe = (proposal: LayoutProposal) =>
      compileWithLayoutHarness(
        {
          ...base,
          items: [{ id: 'a' }],
          border: { meta: { outline: true } },
          defaultCell: { layout: { width: 20, height: 10 } },
        },
        { composites: [queueDefinition], clips: [pathClipDefinition], padding: 0 },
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
      if (outline?.type !== 'path') throw new Error('Missing Queue border');
      expect(outline.commands.at(-1)).toEqual({ kind: 'line', to: [36, 26] });
    }
    expect(() => probe({ x: { kind: 'exact', value: 10 }, y: { kind: 'exact', value: 80 } })).toThrow();
  });

  it.each([
    [
      'right',
      [
        [68, 13],
        [44, 13],
      ],
      [
        [-8, 13],
        [-32, 13],
      ],
    ],
    [
      'left',
      [
        [-32, 13],
        [-8, 13],
      ],
      [
        [44, 13],
        [68, 13],
      ],
    ],
    [
      'down',
      [
        [18, 58],
        [18, 34],
      ],
      [
        [18, -8],
        [18, -32],
      ],
    ],
    [
      'up',
      [
        [18, -32],
        [18, -8],
      ],
      [
        [18, 34],
        [18, 58],
      ],
    ],
  ] as const)('%s 方向入队/出队操作箭头与手写 Core 路径等价并保留分配', (direction, incoming, outgoing) => {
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
  });
});
