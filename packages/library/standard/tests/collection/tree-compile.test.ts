import type { CompileWarning, LayoutProposal } from '@retikz/core';
import { BuiltinCompileWarningCode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { treeDefinition } from '../../src/collection/tree';
import { resolveTree } from '../../src/collection/tree/resolve';
import type { IRTree } from '../../src/collection/tree/schema';
import { compileTestResult } from '../helpers/compilation';
import { compileMeasured } from '../helpers/compile-measured';
import { compileWithLayoutHarness } from '../helpers/layout-harness';
import { leafPrimitives, pathsOf, textsOf } from '../helpers/scene-primitives';

const base = { namespace: 'standard', type: 'tree' } as const;
const compile = (tree: IRTree) => compileMeasured(tree, { composites: [treeDefinition], padding: 0 });

describe('Tree 编译、层级布局、连线边界与命名隔离契约', () => {
  it('样式字段按节点/连线细粒度覆盖，undefined 不遮蔽树默认值', () => {
    const rootWith = (stroke?: string) =>
      resolveTree({ ...base, defaultNode: { style: { stroke: 'red' } }, root: { node: { style: { stroke } } } }).root
        ?.node.style?.stroke;
    expect(rootWith()).toBe('red');
    expect(rootWith('blue')).toBe('blue');

    const { root } = resolveTree({
      ...base,
      defaultNode: { style: { font: { family: 'serif', size: 12 }, opacity: { stroke: 0.4 } } },
      defaultConnection: { path: { style: { opacity: { overall: 0.5, stroke: 0.8 } } } },
      root: {
        node: { style: { font: { size: 20 }, opacity: 0 } },
        children: [{ connection: { path: { style: { opacity: { stroke: 0 } } } } }],
      },
    });
    expect(root?.node.style).toMatchObject({
      font: { family: 'serif', size: 20 },
      opacity: { overall: 0, stroke: 0.4 },
    });
    expect(root?.children[0]?.connection).toMatchObject({ path: { style: { opacity: { overall: 0.5, stroke: 0 } } } });
  });

  it('字符串叶节点与对象等价、null 根为空树、默认单字圆形节点保持 32 最小尺寸', () => {
    expect(compile({ ...base, root: 'A' }).scene).toEqual(compile({ ...base, root: { content: 'A' } }).scene);
    expect(compile({ ...base, root: { content: 'A', children: [null, 'B'] } }).scene).toEqual(
      compile({ ...base, root: { content: 'A', children: [null, { content: 'B' }] } }).scene,
    );
    expect(leafPrimitives(compile({ ...base, root: null }).scene.primitives)).toHaveLength(0);
    expect(compile({ ...base, root: 'A' }).allocationBounds).toEqual({ x: 0, y: 0, width: 32, height: 32 });
  });

  it.each(['down', 'up', 'right', 'left'] as const)('%s 方向保留空子槽，隐藏连接不影响节点分配', direction => {
    const source: IRTree = {
      ...base,
      root: { id: 'parent', content: 'A', children: [null, { id: 'child', content: 'B' }] },
      layout: { direction },
    };
    const result = compile(source);
    const hidden = compile({ ...source, defaultConnection: false });
    expect(hidden.allocationBounds).toEqual(result.allocationBounds);
    expect(textsOf(hidden.scene.primitives)).toEqual(textsOf(result.scene.primitives));
    expect(textsOf(result.scene.primitives)).toHaveLength(2);
  });

  it('逐边覆盖可重新开启或清空箭头，圆形连接命中真实边界并保留外部引用与根标签', () => {
    const enabled = compile({
      ...base,
      defaultConnection: false,
      root: { children: [{ content: 'a', connection: { path: { arrow: { end: {} } } } }, 'b'] },
    });
    expect(pathsOf(enabled.scene.primitives).filter(n => n.arrowEnd !== undefined)).toHaveLength(1);

    const cleared = compile({
      ...base,
      defaultConnection: { path: { arrow: { end: {} } } },
      root: { children: [{ connection: { path: { arrow: {} } } }] },
    });
    expect(pathsOf(cleared.scene.primitives).filter(n => n.arrowEnd !== undefined)).toHaveLength(0);

    const linked = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          {
            ...base,
            id: 'tree-container',
            defaultNode: { layout: { padding: 0, minimumSize: 36 } },
            root: { id: 'p', content: '1', children: [{ id: 'c', content: '2' }] },
            defaultConnection: { path: { meta: { edge: true } } },
            label: { text: 'Tree' },
          },
          {
            type: 'path',
            meta: { external: true },
            children: [
              { type: 'step', kind: 'move', to: [100, 18] },
              { type: 'step', kind: 'line', to: { id: 'p', anchor: 'right' } },
            ],
          },
          {
            type: 'path',
            meta: { container: true },
            children: [
              { type: 'step', kind: 'move', to: [100, 18] },
              { type: 'step', kind: 'line', to: { id: 'tree-container', anchor: 'right' } },
            ],
          },
        ],
      },
      { composites: [treeDefinition] },
    );
    const paths = pathsOf(linked.scene.primitives);
    expect(paths.find(n => n.meta?.edge)?.commands).toEqual([
      { kind: 'move', to: [18, 36] },
      { kind: 'line', to: [18, 68] },
    ]);
    expect(paths.find(n => n.meta?.external)?.commands.at(-1)).toEqual({ kind: 'line', to: [36, 18] });
    expect(paths.some(n => n.meta?.container)).toBe(true);
    expect(textsOf(linked.scene.primitives).some(n => n.lines.some(line => line.text === 'Tree'))).toBe(true);
  });

  it.each(['straight', '-|', '|-', '-|-', '|-|'] as const)('%s 路由连接与直接引用节点的 Core 路径等价', route => {
    for (const direction of ['down', 'up', 'right', 'left'] as const) {
      const connection = route === '-|-' || route === '|-|' ? { route, fraction: 0.3 } : { route };
      const result = compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              ...base,
              layout: { direction },
              root: {
                id: 'parent',
                content: 'A',
                children: [
                  null,
                  {
                    id: 'child',
                    content: 'Long rounded rectangle',
                    node: { shape: { type: 'rectangle', params: { cornerRadius: 8 } } },
                  },
                ],
              },
              defaultConnection: { ...connection, path: { meta: { edge: true } } },
            },
            {
              type: 'path',
              meta: { reference: true },
              children: [
                { type: 'step', kind: 'move', to: { id: 'parent' } },
                route === 'straight'
                  ? { type: 'step', kind: 'line', to: { id: 'child' } }
                  : {
                      type: 'step',
                      kind: 'fold',
                      via: route,
                      ...(route === '-|-' || route === '|-|' ? { fraction: 0.3 } : {}),
                      to: { id: 'child' },
                    },
              ],
            },
          ],
        },
        { composites: [treeDefinition] },
      );
      const paths = pathsOf(result.scene.primitives);
      expect(paths.find(n => n.meta?.edge)?.commands).toEqual(paths.find(n => n.meta?.reference)?.commands);
    }
  });

  it.each(['circle', 'ellipse', 'diamond', 'rectangle'] as const)(
    '%s 带不对称留白与旋转时的边与真实外部引用等价',
    shape => {
      const result = compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              ...base,
              defaults: shape === 'ellipse' ? { node: { rotate: 30 } } : undefined,
              defaultNode: {
                shape,
                layout: { margin: { left: 3, right: 7, top: 2, bottom: 9 }, padding: { left: 4, right: 16 } },
              },
              root: { id: 'p', content: 'wide parent', children: [{ id: 'c', content: 'child' }] },
              defaultConnection: { path: { meta: { edge: true } } },
            },
            {
              type: 'path',
              meta: { reference: true },
              children: [
                { type: 'step', kind: 'move', to: { id: 'p' } },
                { type: 'step', kind: 'line', to: { id: 'c' } },
              ],
            },
          ],
        },
        { composites: [treeDefinition] },
      );
      const paths = pathsOf(result.scene.primitives);
      expect(paths.find(n => n.meta?.edge)?.commands).toEqual(paths.find(n => n.meta?.reference)?.commands);
    },
  );

  it('空子槽保留默认宽度、同层非均匀子树中心对齐且父节点居于直属子节点中心之间', () => {
    const centers = (missing: boolean) => {
      const result = compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              ...base,
              defaultNode: { layout: { padding: 0, minimumSize: 36 } },
              root: { id: 'p', children: [...(missing ? [null] : []), { id: 'c' }] },
            },
            {
              type: 'path',
              meta: { measure: true },
              children: [
                { type: 'step', kind: 'move', to: { id: 'p', anchor: 'center' } },
                { type: 'step', kind: 'line', to: { id: 'c', anchor: 'center' } },
              ],
            },
          ],
        },
        { composites: [treeDefinition] },
      );
      return pathsOf(result.scene.primitives).find(n => n.meta?.measure);
    };
    expect(centers(false)?.commands).toEqual([
      { kind: 'move', to: [18, 18] },
      { kind: 'line', to: [18, 86] },
    ]);
    expect(centers(true)?.commands).toEqual([
      { kind: 'move', to: [48, 18] },
      { kind: 'line', to: [78, 86] },
    ]);

    for (const direction of ['down', 'up', 'right', 'left'] as const) {
      const siblingResult = compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              ...base,
              layout: { direction },
              defaultNode: { layout: { padding: 0, minimumSize: 36 } },
              root: { children: [{ id: 'a', node: { layout: { minimumSize: 80 } } }, { id: 'b' }] },
            },
            {
              type: 'path',
              meta: { centers: true },
              children: [
                { type: 'step', kind: 'move', to: { id: 'a', anchor: 'center' } },
                { type: 'step', kind: 'line', to: { id: 'b', anchor: 'center' } },
              ],
            },
          ],
        },
        { composites: [treeDefinition] },
      );
      const edge = pathsOf(siblingResult.scene.primitives).find(n => n.meta?.centers);
      if (edge === undefined) throw new Error('Missing center evidence');
      const [a, b] = edge.commands;
      if (a.kind !== 'move' || b.kind !== 'line') throw new Error('Unexpected center evidence');
      const main = direction === 'down' || direction === 'up' ? 1 : 0;
      const cross = main === 1 ? 0 : 1;
      expect(a.to[main]).toBe(b.to[main]);
      expect(b.to[cross] - a.to[cross]).toBe(40 + 24 + 18);

      const balanced = compileTestResult(
        {
          type: 'scene',
          version: 1,
          children: [
            {
              ...base,
              layout: { direction },
              root: {
                id: 'a',
                content: 'A',
                children: [
                  { id: 'b', content: 'B' },
                  { id: 'c', content: 'C', children: [null, { id: 'd', content: 'D' }] },
                ],
              },
            },
            ...['a', 'b', 'c', 'd'].map(id => ({
              type: 'path' as const,
              meta: { center: id },
              children: [
                { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
                { type: 'step' as const, kind: 'line' as const, to: { id, anchor: 'center' } },
              ],
            })),
          ],
        },
        { composites: [treeDefinition] },
      );
      const coordinate = (id: string) => {
        const path = pathsOf(balanced.scene.primitives).find(node => node.meta?.center === id);
        const command = path?.commands.at(-1);
        if (command?.kind !== 'line') throw new Error('Missing center coordinate');
        return command.to[direction === 'down' || direction === 'up' ? 0 : 1];
      };
      expect(coordinate('a')).toBeCloseTo((coordinate('b') + coordinate('c')) / 2, 2);
      expect(coordinate('b')).toBeLessThan(coordinate('c'));
      expect(coordinate('c')).toBeLessThan(coordinate('d'));
    }
  });

  it('多棵匿名树、匿名/显式混用与 localNamespace 隔离均不产生内部引用冲突', () => {
    const shifted = compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          { ...base, root: { children: ['a', 'b'] } },
          {
            ...base,
            defaultNode: { layout: { padding: 0, minimumSize: 36 } },
            transforms: [{ kind: 'translate', x: 200, y: 100 }],
            root: { id: 'shifted', children: ['c'] },
          },
          {
            type: 'path',
            meta: { external: true },
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'shifted', anchor: 'center' } },
            ],
          },
        ],
      },
      { composites: [treeDefinition] },
    );
    expect(
      pathsOf(shifted.scene.primitives)
        .find(n => n.meta?.external)
        ?.commands.at(-1),
    ).toEqual({
      kind: 'line',
      to: [218, 118],
    });

    const edges = (named: boolean) =>
      pathsOf(
        compile({
          ...base,
          root: {
            ...(named ? { id: 'root' } : {}),
            content: 'A',
            children: [
              { id: 'tree-node-0', content: 'B', children: [{ ...(named ? { id: 'leaf' } : {}), content: 'C' }] },
              'D',
            ],
          },
          defaultConnection: { route: '-|-', path: { meta: { edge: true } } },
        }).scene.primitives,
      )
        .filter(n => n.meta?.edge)
        .map(n => n.commands);
    expect(edges(false)).toHaveLength(3);
    expect(edges(false)).toEqual(edges(true));

    // localNamespace: true 隔离同名节点，不触发重复 ID 警告且外部路径不解析内部节点
    const warnings: Array<CompileWarning> = [];
    compileTestResult(
      {
        type: 'scene',
        version: 1,
        children: [
          { ...base, localNamespace: true, root: { id: 'shared', content: 'A' } },
          { ...base, localNamespace: true, root: { id: 'shared', content: 'B' } },
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'shared' } },
            ],
          },
        ],
      },
      { composites: [treeDefinition], onWarn: warning => warnings.push(warning) },
    );
    expect(warnings.filter(w => w.code === BuiltinCompileWarningCode.DuplicateNodeId)).toHaveLength(0);
    expect(warnings.map(w => w.code)).toContain('UNRESOLVED_NODE_REFERENCE');
  });

  it('父分配保留自然节点尺寸，过小约束失败', () => {
    const probe = (proposal: LayoutProposal) =>
      compileWithLayoutHarness(
        { ...base, root: {}, defaultNode: { layout: { padding: 0, minimumSize: 36 } } },
        { composites: [treeDefinition] },
        { proposal },
      ).observed.allocationBounds;

    expect(probe({ x: { kind: 'exact', value: 100 }, y: { kind: 'range', min: 80, max: 100 } })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
    expect(() => probe({ x: { kind: 'exact', value: 10 }, y: { kind: 'exact', value: 10 } })).toThrow();
  });
});
