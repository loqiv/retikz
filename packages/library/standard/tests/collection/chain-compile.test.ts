import type { LayoutProposal, PathPrimitive } from '@retikz/core';
import { pathClipDefinition } from '@retikz/extension';
import { describe, expect, it } from 'vitest';

import { chainDefinition, createChain } from '../../src/collection/chain';
import { resolveChain } from '../../src/collection/chain/resolve';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { sceneCellBounds, sceneNodeBounds, sceneNodes } from '../helpers/scene-geometry';
import { leafPrimitives, textsOf } from '../helpers/scene-primitives';

const compile = (input: Parameters<typeof createChain>[0]) =>
  compileMeasured(createChain(input), { composites: [chainDefinition], clips: [pathClipDefinition], padding: 0 });

const connections = (result: ReturnType<typeof compile>) =>
  leafPrimitives(result.scene.primitives).filter(
    (p): p is PathPrimitive => p.type === 'path' && p.meta?.chainConnection === true,
  );

const base = { namespace: 'standard', type: 'chain' } as const;

describe('Chain 编译、分支布局与连线路由契约', () => {
  it('分支中 undefined 间距继承父级，零间距显式覆盖，透明度合并保留描边透明度', () => {
    const gapOf = (gap?: number) => {
      const block = resolveChain({
        ...base,
        layout: { gap: 60 },
        items: [{ kind: 'parallel', layout: { gap }, branches: [{ items: ['A'] }, { items: ['B'] }] }],
      }).items[0];
      return block.kind === 'parallel' ? block.layout.gap : undefined;
    };
    expect(gapOf()).toBe(60);
    expect(gapOf(0)).toBe(0);

    const { items } = resolveChain({
      ...base,
      defaultConnection: { path: { style: { opacity: { stroke: 0.6 } } } },
      items: [
        {
          kind: 'parallel',
          defaultConnection: { path: { style: { opacity: 0 } } },
          branches: [{ items: ['A', 'B'] }, { items: ['C'] }],
        },
      ],
    });
    expect(items[0]).toMatchObject({ connection: { path: { style: { opacity: { overall: 0, stroke: 0.6 } } } } });
  });

  it('奇数空轨道留在末端，JSON 数据不猜测分支结构', () => {
    const result = compile({
      items: [
        'A',
        {
          kind: 'parallel',
          branches: [
            { items: [{ kind: 'cell', id: 'first' }, 'B', 'C', 'D'] },
            { items: [{ kind: 'cell', id: 'short' }] },
          ],
        },
        'E',
      ],
      layout: { gap: 10, justify: 'center' },
      defaultCell: { layout: { width: 20, height: 10 } },
    });
    expect(sceneNodeBounds(result.scene, 'short').x - sceneNodeBounds(result.scene, 'first').x).toBe(30);

    const value = { kind: 'parallel', branches: [['A'], ['B']] };
    const texts = textsOf(compile({ data: [value], dataExpand: false }).scene.primitives);
    expect(texts).toHaveLength(1);
    expect(texts[0].lines[0].text).toBe(JSON.stringify(value));
  });

  it('外部路径连接显式单元边框，局部命名空间隔离同名内容', () => {
    const result = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          createChain({
            items: [{ kind: 'cell', id: 'target' }],
            transforms: [{ kind: 'translate', x: 7, y: 11 }],
            defaultCell: { layout: { width: 20, height: 10 } },
          }),
          {
            type: 'path',
            style: { stroke: 'red' },
            meta: { external: true },
            children: [
              { type: 'step', kind: 'move', to: [50, 16] },
              { type: 'step', kind: 'line', to: { id: 'target', anchor: 'right' } },
            ],
          },
          createChain({
            id: 'local',
            localNamespace: true,
            items: [{ kind: 'cell', id: 'target' }],
            transforms: [{ kind: 'translate', x: 100, y: 0 }],
          }),
        ],
      },
      { composites: [chainDefinition], clips: [pathClipDefinition] },
    );
    const path = leafPrimitives(result.scene.primitives).find(p => p.type === 'path' && p.meta?.external === true);
    expect(path?.type).toBe('path');
    if (path?.type === 'path') expect(path.commands.at(-1)).toEqual({ kind: 'line', to: [27, 16] });
    expect(sceneNodes(result.scene).filter(node => node.id === 'target')).toHaveLength(2);
  });

  it('共享轨道采用实际相邻项间距需求，嵌套并行块允许缩小局部间距且不重置继承对齐', () => {
    const nestedGap = compile({
      items: [
        'Root',
        {
          kind: 'parallel',
          branches: [
            {
              items: [
                'A',
                {
                  kind: 'parallel',
                  layout: { gap: 6 },
                  branches: [{ items: ['B', { kind: 'cell', id: 'last' }] }, { items: ['D'] }],
                },
                { kind: 'cell', id: 'after' },
              ],
            },
            { items: ['Short'] },
          ],
        },
        'End',
      ],
      layout: { gap: 24 },
      defaultCell: { layout: { width: 20, height: 10 } },
    });
    const last = sceneNodeBounds(nestedGap.scene, 'last');
    const after = sceneNodeBounds(nestedGap.scene, 'after');
    expect(after.x - last.x - last.width).toBe(6);

    const inheritedAlign = compile({
      items: [
        'A',
        {
          kind: 'parallel',
          layout: { gap: 30 },
          branches: [{ items: [{ kind: 'cell', id: 'long' }, 'B'] }, { items: [{ kind: 'cell', id: 'short' }] }],
        },
        'E',
      ],
      layout: { spacing: 'independent', justify: 'end' },
      defaultCell: { layout: { width: 20, height: 10 } },
    });
    expect(sceneNodeBounds(inheritedAlign.scene, 'short').x - sceneNodeBounds(inheritedAlign.scene, 'long').x).toBe(50);
  });

  it('父约束不足时失败，充足空间不拉伸单元或间距', () => {
    const run = (proposal: LayoutProposal) =>
      compileWithLayoutHarness(
        createChain({
          items: [
            { kind: 'cell', id: 'a' },
            { kind: 'cell', id: 'b' },
          ],
          layout: { gap: 10 },
          defaultCell: { layout: { width: 20, height: 10 } },
        }),
        { composites: [chainDefinition], clips: [pathClipDefinition] },
        { proposal },
      );

    expect(() => run({ x: { kind: 'exact', value: 40 }, y: { kind: 'exact', value: 20 } })).toThrow();

    const { output } = run({ x: { kind: 'exact', value: 100 }, y: { kind: 'exact', value: 20 } });
    const first = sceneNodeBounds(output.scene, 'a');
    const second = sceneNodeBounds(output.scene, 'b');
    expect(first.width).toBe(20);
    expect(second.x - first.x).toBe(30);
  });

  it('不等尺寸步骤保持中心对齐且嵌套块不摊平成全局轨道', () => {
    const result = compile({
      items: [
        'A',
        {
          kind: 'parallel',
          branches: [
            { items: [{ kind: 'cell', id: 'wide', layout: { width: 80, height: 30 } }, 'B', 'C'] },
            {
              items: [
                { kind: 'cell', id: 'small' },
                { kind: 'parallel', branches: [{ items: ['D', 'E'] }, { items: ['F'] }] },
                'G',
              ],
            },
          ],
        },
        'H',
      ],
      layout: { gap: 10, branchGap: 10 },
      defaultCell: { layout: { width: 20, height: 10 } },
    });
    const wide = sceneNodeBounds(result.scene, 'wide');
    const small = sceneNodeBounds(result.scene, 'small');

    expect(small.x + small.width / 2).toBe(wide.x + wide.width / 2);
    expect(small.width).toBe(20);
    expect(wide.width).toBe(80);
    expect(small.y).toBeGreaterThanOrEqual(wide.y + wide.height + 10);
    expect(sceneCellBounds(result.scene)).toHaveLength(10);
    expect(textsOf(result.scene.primitives)).toHaveLength(8);
  });

  it('正交通道在完整分支之外、纵向与横向互为转置，局部连接覆盖保留样式并可清空箭头', () => {
    const source = {
      defaultConnection: { path: { arrow: {}, meta: { chainConnection: true } } },
      items: [
        { kind: 'cell' as const, id: 'a' },
        {
          kind: 'parallel' as const,
          branches: [
            { items: [{ kind: 'cell' as const, id: 'b' }, 'C'] },
            { items: [{ kind: 'cell' as const, id: 'd' }] },
          ],
        },
        { kind: 'cell' as const, id: 'e' },
      ],
      layout: { gap: 10, branchGap: 10 },
      defaultCell: { layout: { width: 20, height: 20 } },
    };
    const paths = connections(compile(source));
    expect(paths).toHaveLength(5);
    expect(paths[0].commands).toEqual([
      { kind: 'move', to: [20, 25] },
      { kind: 'line', to: [25, 25] },
      { kind: 'line', to: [25, 10] },
      { kind: 'line', to: [30, 10] },
    ]);
    expect(paths.at(-1)!.commands).toEqual([
      { kind: 'move', to: [50, 40] },
      { kind: 'line', to: [85, 40] },
      { kind: 'line', to: [85, 25] },
      { kind: 'line', to: [90, 25] },
    ]);

    const down = connections(compile({ ...source, layout: { ...source.layout, direction: 'down' } }));
    expect(down[0].commands).toEqual([
      { kind: 'move', to: [25, 20] },
      { kind: 'line', to: [25, 25] },
      { kind: 'line', to: [10, 25] },
      { kind: 'line', to: [10, 30] },
    ]);

    const overridden = connections(
      compile({
        defaultConnection: { path: { meta: { chainConnection: true }, style: { stroke: 'blue', strokeWidth: 3 } } },
        items: [
          'A',
          {
            kind: 'parallel',
            defaultConnection: { route: 'straight', path: { arrow: {}, style: { stroke: 'red' } } },
            branches: [{ items: ['B', 'C'] }, { items: ['D'] }],
          },
          'E',
          'F',
        ],
      }),
    );
    expect(overridden).toHaveLength(6);
    for (const path of overridden.slice(0, 5)) {
      expect(path.stroke).toBe('red');
      expect(path.strokeWidth).toBe(3);
      expect(path.arrowEnd).toBeUndefined();
      expect(path.commands).toHaveLength(2);
    }
    expect(overridden[5].arrowEnd).toBeDefined();
    expect(overridden[5].stroke).toBe('blue');
  });

  it('空根保持零分配与标签，单单元无连接，骨架与显式结构完全等价', () => {
    const empty = compile({ items: [], label: { text: 'Chain', position: 'top' } });
    expect(empty.allocationBounds).toMatchObject({ width: 0, height: 0 });
    expect(textsOf(empty.scene.primitives).some(p => p.lines[0].text === 'Chain')).toBe(true);

    const single = compile({
      items: [{ kind: 'cell', id: 'only' }],
      transforms: [{ kind: 'rotate', degrees: 90 }],
      defaultConnection: { path: { meta: { chainConnection: true } } },
      defaultCell: { layout: { width: 30, height: 10 } },
    });
    expect(connections(single)).toHaveLength(0);
    expect(sceneNodeBounds(single.scene, 'only').width).toBeCloseTo(10);
    expect(sceneNodeBounds(single.scene, 'only').height).toBeCloseTo(30);

    const skeleton = compile({ skeleton: { count: 3 } });
    expect(skeleton.scene).toEqual(compile({ skeleton: { labels: ['', '', ''] } }).scene);
    expect(skeleton.scene).toEqual(compile({ skeleton: { items: ['', '', ''] } }).scene);

    const nested = { branches: [['B', { branches: [['C'], ['D']] }, 'E'], ['F']] };
    expect(compile({ skeleton: { items: ['A', nested, 'G'] } }).scene).toEqual(
      compile({
        items: [
          'A',
          {
            kind: 'parallel',
            branches: [
              { items: ['B', { kind: 'parallel', branches: [{ items: ['C'] }, { items: ['D'] }] }, 'E'] },
              { items: ['F'] },
            ],
          },
          'G',
        ],
      }).scene,
    );
  });

  it('支持分支对齐、主干对齐与纵向布局物理宽高保留', () => {
    for (const spacing of ['independent', 'steps'] as const) {
      for (const justify of ['start', 'center', 'end'] as const) {
        const result = compile({
          items: [
            'A',
            {
              kind: 'parallel',
              branches: [{ items: [{ kind: 'cell', id: 'b' }, 'C', 'D'] }, { items: [{ kind: 'cell', id: 's' }] }],
            },
            'E',
          ],
          layout: { gap: 10, spacing, justify },
          defaultCell: { layout: { width: 20, height: 10 } },
        });
        expect(sceneNodeBounds(result.scene, 's').x - sceneNodeBounds(result.scene, 'b').x).toBe(
          justify === 'start' ? 0 : justify === 'center' ? 30 : 60,
        );
      }
    }

    for (const branchAlign of ['start', 'center', 'end', { branch: 1 }] as const) {
      const result = compile({
        items: [
          { kind: 'cell', id: 'a' },
          {
            kind: 'parallel',
            branches: [{ items: [{ kind: 'cell', id: 'b' }] }, { items: [{ kind: 'cell', id: 'c' }] }],
          },
          'E',
        ],
        layout: { branchGap: 10, branchAlign },
        defaultCell: { layout: { width: 20, height: 10 } },
      });
      expect(sceneNodeBounds(result.scene, 'a').y - sceneNodeBounds(result.scene, 'b').y).toBe(
        branchAlign === 'start' ? 0 : branchAlign === 'center' ? 10 : 20,
      );
    }

    const vertical = compile({
      items: [
        { kind: 'cell', id: 'a' },
        { kind: 'cell', id: 'b' },
      ],
      layout: { direction: 'down', gap: 12 },
      defaultCell: { layout: { width: 30, height: 10 } },
    });
    const cells = sceneCellBounds(vertical.scene);
    expect(cells[0]).toMatchObject({ width: 30, height: 10 });
    expect(cells[1].y - cells[0].y).toBe(22);
  });

  it.each([
    {
      direction: 'right' as const,
      route: '-|-' as const,
      points: [
        [17.5, 15],
        [17.5, 10],
        [30, 10],
      ],
    },
    {
      direction: 'right' as const,
      route: '|-|' as const,
      points: [
        [20, 21.25],
        [40, 21.25],
        [40, 20],
      ],
    },
    {
      direction: 'down' as const,
      route: '-|-' as const,
      points: [
        [21.25, 20],
        [21.25, 40],
        [20, 40],
      ],
    },
    {
      direction: 'down' as const,
      route: '|-|' as const,
      points: [
        [15, 17.5],
        [10, 17.5],
        [10, 30],
      ],
    },
  ])('显式三段 $route 在 $direction 排列中保持物理方向并继承中段比例', ({ direction, route, points }) => {
    const result = compile({
      defaultConnection: { route, fraction: 0.25, path: { arrow: {}, meta: { chainConnection: true } } },
      items: [
        'A',
        { kind: 'parallel', defaultConnection: { route }, branches: [{ items: ['B', 'C'] }, { items: ['D'] }] },
        'E',
      ],
      layout: { direction, gap: 10, branchGap: 10 },
      defaultCell: { layout: { width: 20, height: 20 } },
    });
    expect(connections(result)[0].commands).toEqual(
      points.map((to, index) => ({ kind: index === 0 ? 'move' : 'line', to })),
    );
  });

  it.each([
    {
      direction: 'right' as const,
      route: '|-' as const,
      points: [
        [10, 15],
        [10, 10],
        [30, 10],
      ],
    },
    {
      direction: 'right' as const,
      route: '-|' as const,
      points: [
        [20, 25],
        [40, 25],
        [40, 20],
      ],
    },
    {
      direction: 'down' as const,
      route: '|-' as const,
      points: [
        [25, 20],
        [25, 40],
        [20, 40],
      ],
    },
    {
      direction: 'down' as const,
      route: '-|' as const,
      points: [
        [15, 10],
        [10, 10],
        [10, 30],
      ],
    },
  ])('两段 $route 在 $direction 排列中按路径方向连接单元边界', ({ direction, route, points }) => {
    const result = compile({
      defaultConnection: { route, path: { arrow: {}, meta: { chainConnection: true } } },
      items: ['A', { kind: 'parallel', branches: [{ items: ['B'] }, { items: ['C'] }] }, 'D'],
      layout: { direction, gap: 10, branchGap: 10 },
      defaultCell: { layout: { width: 20, height: 20 } },
    });
    expect(connections(result)[0].commands).toEqual(
      points.map((to, index) => ({ kind: index === 0 ? 'move' : 'line', to })),
    );
  });

  it('三段折线默认中点、零比例覆盖、样式继承原路由、切换路由重置比例，且嵌套分支连接贴合最终边界', () => {
    for (const fraction of [undefined, 0]) {
      const result = compile({
        defaultConnection: {
          route: '-|-',
          fraction: fraction === undefined ? undefined : 0.75,
          path: { arrow: {}, meta: { chainConnection: true } },
        },
        items: [
          'A',
          {
            kind: 'parallel',
            defaultConnection: { route: '-|-', fraction },
            branches: [{ items: ['B', 'C'] }, { items: ['D'] }],
          },
          'E',
        ],
        layout: { gap: 10, branchGap: 10 },
        defaultCell: { layout: { width: 20, height: 20 } },
      });
      expect(connections(result)[0].commands).toContainEqual({
        kind: 'line',
        to: [fraction === undefined ? 25 : 10, 10],
      });
    }

    for (const route of [undefined, 'straight', '|-|'] as const) {
      const path = connections(
        compile({
          defaultConnection: { route: '-|-', fraction: 0.25, path: { arrow: {}, meta: { chainConnection: true } } },
          items: [
            'A',
            {
              kind: 'parallel',
              defaultConnection: { route, path: { style: { stroke: 'red' } } },
              branches: [{ items: ['B'] }, { items: ['C'] }],
            },
            'D',
          ],
          layout: { gap: 10, branchGap: 10 },
          defaultCell: { layout: { width: 20, height: 20 } },
        }),
      )[0];
      expect(path.stroke).toBe('red');
      expect(path.commands).toEqual(
        route === 'straight'
          ? [
              { kind: 'move', to: [20, 20] },
              { kind: 'line', to: [30, 15] },
            ]
          : route === '|-|'
            ? [
                { kind: 'move', to: [20, 17.5] },
                { kind: 'line', to: [30, 17.5] },
              ]
            : [
                { kind: 'move', to: [17.5, 15] },
                { kind: 'line', to: [17.5, 10] },
                { kind: 'line', to: [30, 10] },
              ],
      );
    }

    for (const direction of ['right', 'down'] as const) {
      const result = compile({
        defaultConnection: { path: { arrow: {}, meta: { chainConnection: true } } },
        items: [
          { kind: 'cell', id: 'a' },
          {
            kind: 'parallel',
            branches: [
              {
                items: [
                  { kind: 'cell', id: 'b', layout: { width: 60, height: 60 } },
                  {
                    kind: 'parallel',
                    branches: [{ items: [{ kind: 'cell', id: 'c' }] }, { items: [{ kind: 'cell', id: 'd' }] }],
                  },
                  { kind: 'cell', id: 'e' },
                ],
              },
              { items: [{ kind: 'cell', id: 'f' }] },
            ],
          },
          { kind: 'cell', id: 'g' },
        ],
        layout: { direction, gap: 10, branchGap: 10 },
        defaultCell: { layout: { width: 20, height: 20 } },
      });
      const paths = connections(result);
      expect(paths).toHaveLength(8);
      for (const [from, to] of [
        ['a', 'b'],
        ['a', 'f'],
        ['b', 'c'],
        ['b', 'd'],
        ['c', 'e'],
        ['d', 'e'],
        ['e', 'g'],
        ['f', 'g'],
      ]) {
        const a = sceneNodeBounds(result.scene, from);
        const b = sceneNodeBounds(result.scene, to);
        const source =
          direction === 'right' ? [a.x + a.width, a.y + a.height / 2] : [a.x + a.width / 2, a.y + a.height];
        const target = direction === 'right' ? [b.x, b.y + b.height / 2] : [b.x + b.width / 2, b.y];
        expect(
          paths.some(
            path =>
              JSON.stringify(path.commands[0]) === JSON.stringify({ kind: 'move', to: source }) &&
              JSON.stringify(path.commands.at(-1)) === JSON.stringify({ kind: 'line', to: target }),
          ),
        ).toBe(true);
      }
    }
  });
});
