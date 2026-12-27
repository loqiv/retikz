import type { GroupPrimitive, IRScene, PathCommand, PathPrimitive, ScenePrimitive } from '@retikz/core';
import { definePath, PathBaseSchema, SceneSchema } from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';
import { string } from 'zod';

import { boundaryKey } from '../../../../core/src/resolve';
import { SceneReconciler } from '../../../src';
import { createCachedTextMeasurer } from '../../../src/execute/runtime/text-cache';
import { compileTestResult } from '../../helpers/compilation';

const flattenPrimitives = (primitives: ReadonlyArray<ScenePrimitive>): Array<ScenePrimitive> => {
  const result: Array<ScenePrimitive> = [];
  for (const primitive of primitives) {
    if (primitive.type === 'group') {
      result.push(...flattenPrimitives(primitive.children));
    } else {
      result.push(primitive);
    }
  }
  return result;
};

const firstPathCommands = (scene: { primitives: ReadonlyArray<ScenePrimitive> }): ReadonlyArray<PathCommand> => {
  const path = flattenPrimitives(scene.primitives).find((p): p is PathPrimitive => p.type === 'path');
  if (path === undefined) throw new Error('Expected a compiled PathPrimitive');
  return path.commands;
};

describe('K10–K23 编译与解析回归测试', () => {
  describe('K10 & K11：特殊路径步骤后的相对坐标基准与画笔写回', () => {
    it('smooth 步骤内 relative 与 relativeAccumulate 均基于前序特殊步骤端点而非原点', () => {
      const scene: IRScene = {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [10, 20] },
              { type: 'step', kind: 'axis-line', axis: 'horizontal', to: [50, 60] },
              {
                type: 'step',
                kind: 'smooth',
                points: [{ relative: [10, 0] }, { relative: [20, 10] }],
              },
            ],
          },
        ],
      };

      const commands = firstPathCommands(compileTestResult(scene).scene);
      const last = commands.at(-1);
      // axis-line horizontal 从 [10, 20] 投影到 x=50 => [50, 20]；第二个 relative 非累积基准 -> [70, 30]
      expect(last).toMatchObject({ to: [70, 30] });

      const accumScene: IRScene = {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [10, 20] },
              { type: 'step', kind: 'axis-line', axis: 'horizontal', to: [50, 60] },
              {
                type: 'step',
                kind: 'smooth',
                points: [{ relativeAccumulate: [10, 0] }, { relativeAccumulate: [20, 10] }],
              },
            ],
          },
        ],
      };

      const accumCommands = firstPathCommands(compileTestResult(accumScene).scene);
      // 累积基准：[50, 20] -> [60, 20] -> [80, 30]
      expect(accumCommands.at(-1)).toMatchObject({ to: [80, 30] });
    });

    it('arc 接续 arc、cycle 写回闭合点、以及独立 rectangle 后接 line 均保持画笔连续', () => {
      // arc -> arc：第二段无显式 center 的 arc 以第一段 arc 终点为圆心
      const arcChain = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'arc', radius: 10, startAngle: 0, endAngle: 90 },
              { type: 'step', kind: 'arc', radius: 10, startAngle: 0, endAngle: 90 },
            ],
          },
        ],
      }).scene;
      const arcCmds = firstPathCommands(arcChain);
      const arcs = arcCmds.filter(c => c.kind === 'arc');
      expect(arcs).toHaveLength(2);
      // 第一段 center=(0,0), endAngle=90 => 终点=(0,10)；第二段以画笔终点 (0,10) 为 center
      expect(arcs[1]).toMatchObject({ center: [0, 10] });

      // cycle 后接 relative line：画笔写回闭合点 [10, 20]
      const afterCycle = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [10, 20] },
              { type: 'step', kind: 'line', to: [40, 20] },
              { type: 'step', kind: 'line', to: [40, 50] },
              { type: 'step', kind: 'cycle' },
              { type: 'step', kind: 'line', to: { relative: [5, 0] } },
            ],
          },
        ],
      }).scene;
      const cycleCmds = firstPathCommands(afterCycle);
      expect(cycleCmds.at(-1)).toEqual({ kind: 'line', to: [15, 20] });

      // 独立 rectangle 起手后直接接 line
      const rectThenLine = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'rectangle', from: [0, 0], to: [40, 20] },
              { type: 'step', kind: 'line', to: [60, 20] },
            ],
          },
        ],
      }).scene;
      const rectCmds = firstPathCommands(rectThenLine);
      expect(rectCmds.at(-1)).toEqual({ kind: 'line', to: [60, 20] });
    });

    it('显式 center 的 arc 之后接 relative 步骤使用 arc 终点作为相对基准', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'arc', center: [50, 0], radius: 10, startAngle: 0, endAngle: 90 },
              { type: 'step', kind: 'line', to: { relative: [15, 0] } },
            ],
          },
        ],
      }).scene;
      // center=[50,0], radius=10, endAngle=90 -> 终点 [50, 10] -> +[15, 0] = [65, 10]
      expect(firstPathCommands(scene).at(-1)).toEqual({ kind: 'line', to: [65, 10] });
    });
  });

  describe('K12：显式同点 move 必须开启独立子路径', () => {
    it('同点显式 move 不合并进前一段，后续 cycle 回到该子路径起点', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [50, 0] },
              { type: 'step', kind: 'move', to: [50, 0] },
              { type: 'step', kind: 'line', to: [50, 50] },
              { type: 'step', kind: 'line', to: [100, 50] },
              { type: 'step', kind: 'cycle' },
            ],
          },
        ],
      }).scene;
      const cmds = firstPathCommands(scene);
      const moves = cmds.filter(c => c.kind === 'move');
      expect(moves).toHaveLength(2);
      expect(moves[1]).toEqual({ kind: 'move', to: [50, 0] });

      // move A -> line B -> line A -> move A -> cycle：显式 move A 后 cycle 关闭新子路径而非前一条
      const cycleAfterSamePointMove = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [40, 0] },
              { type: 'step', kind: 'line', to: [0, 0] },
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'cycle' },
            ],
          },
        ],
      }).scene;
      const cycleAfterMoveCmds = firstPathCommands(cycleAfterSamePointMove);
      expect(cycleAfterMoveCmds.filter(c => c.kind === 'move')).toHaveLength(2);
      expect(cycleAfterMoveCmds.slice(-2)).toEqual([{ kind: 'move', to: [0, 0] }, { kind: 'close' }]);
    });
  });

  describe('K13：曲线或圆弧后接折线时保留折线圆角', () => {
    it('圆角闭合子路径后接相对线仍以原闭合点作为起点', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            cornerRadius: 8,
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [40, 0] },
              { type: 'step', kind: 'line', to: [40, 40] },
              { type: 'step', kind: 'line', to: [0, 40] },
              { type: 'step', kind: 'cycle' },
              { type: 'step', kind: 'line', to: { relative: [10, 0] } },
            ],
          },
        ],
      }).scene;
      const cmds = firstPathCommands(scene);
      const closeIndex = cmds.findIndex(c => c.kind === 'close');
      expect(closeIndex).toBeGreaterThan(0);
      expect(cmds[closeIndex + 1]).toEqual({ kind: 'move', to: [0, 0] });
      expect(cmds[closeIndex + 2]).toEqual({ kind: 'line', to: [10, 0] });
    });
    it('cubic 或 arc 后接两段 line 且设置 cornerRadius 时输出圆角 arc', () => {
      const cubicScene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            cornerRadius: 8,
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'cubic', control1: [10, 20], control2: [30, 20], to: [40, 0] },
              { type: 'step', kind: 'line', to: [100, 0] },
              { type: 'step', kind: 'line', to: [100, 60] },
            ],
          },
        ],
      }).scene;
      expect(firstPathCommands(cubicScene).some(c => c.kind === 'arc')).toBe(true);

      const arcScene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            cornerRadius: 8,
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'arc', radius: 10, startAngle: 0, endAngle: 90 },
              { type: 'step', kind: 'line', to: [60, 10] },
              { type: 'step', kind: 'line', to: [60, 70] },
            ],
          },
        ],
      }).scene;
      // 原始 1 个 arc + 圆角 1 个 arc = 2 个 arc
      expect(firstPathCommands(arcScene).filter(c => c.kind === 'arc')).toHaveLength(2);
    });
  });

  describe('K14：多子路径复合填充遇端点箭头时保持 evenodd 镂空语义', () => {
    it('同路径内外环 + fill + fillRule: evenodd + arrow.end 拆分为复合填充层与独立描边层', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            arrow: { end: { shape: 'stealth' } },
            style: { fill: '#2563eb', fillRule: 'evenodd', stroke: '#1e293b' },
            children: [
              { type: 'step', kind: 'rectangle', from: [0, 0], to: [100, 100] },
              { type: 'step', kind: 'rectangle', from: [25, 25], to: [75, 75] },
              { type: 'step', kind: 'move', to: [120, 0] },
              { type: 'step', kind: 'line', to: [200, 0] },
            ],
          },
        ],
      }).scene;

      const group = scene.primitives[0] as GroupPrimitive;
      expect(group.type).toBe('group');
      const pathPrims = flattenPrimitives(group.children).filter((p): p is PathPrimitive => p.type === 'path');
      const fillPrim = pathPrims.find(p => p.fill === '#2563eb');
      expect(fillPrim).toBeDefined();
      expect(fillPrim?.stroke).toBe('none');
      expect(fillPrim?.fillRule).toBe('evenodd');
      // 复合填充层包含全部 3 个子路径（3 个 move 命令）
      expect(fillPrim?.commands.filter(c => c.kind === 'move')).toHaveLength(3);
      // 描边层均不单独填充
      const strokePrims = pathPrims.filter(p => p !== fillPrim && p.stroke === '#1e293b');
      expect(strokePrims.length).toBeGreaterThanOrEqual(3);
      expect(strokePrims.every(p => p.fill === 'none')).toBe(true);
    });

    it('多子路径拆分填充与描边时保持 opacity 且不在 GroupPrimitive 上写入越界字段', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            arrow: { end: { shape: 'stealth' } },
            style: { fill: '#2563eb', fillRule: 'evenodd', stroke: '#1e293b', opacity: 0.5 },
            children: [
              { type: 'step', kind: 'rectangle', from: [0, 0], to: [100, 100] },
              { type: 'step', kind: 'rectangle', from: [25, 25], to: [75, 75] },
              { type: 'step', kind: 'move', to: [120, 0] },
              { type: 'step', kind: 'line', to: [200, 0] },
            ],
          },
        ],
      }).scene;

      const group = scene.primitives[0] as GroupPrimitive;
      expect(group.type).toBe('group');
      expect('opacity' in group).toBe(false);
      const innerPaths = flattenPrimitives(group.children).filter((p): p is PathPrimitive => p.type === 'path');
      expect(innerPaths.every(p => p.opacity === 0.5)).toBe(true);
    });
  });

  describe('K15：非对易与含反射 Scope 变换的精确锚点与连接边界', () => {
    it('[scale(2,1), rotate(90)] 与 [rotate(90), scale(2,1)] 产生不同的精确锚点', () => {
      const makeScene = (
        transforms: NonNullable<Extract<IRScene['children'][number], { type: 'scope' }>['transforms']>,
      ): IRScene => ({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'scope',
            transforms,
            children: [
              {
                type: 'node',
                id: 'box',
                position: [0, 0],
                shape: 'rectangle',
                width: 40,
                height: 20,
              },
            ],
          },
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: { id: 'box', anchor: 'right' } },
              { type: 'step', kind: 'line', to: [100, 100] },
            ],
          },
        ],
      });

      // [scale(2,1), rotate(90)] 按矩阵右乘先 rotate(90) 再 scale(2,1): local right=(20,0) -> (0,20) -> (0,20)
      const srCmds = firstPathCommands(
        compileTestResult(
          makeScene([
            { kind: 'scale', x: 2, y: 1 },
            { kind: 'rotate', degrees: 90 },
          ]),
        ).scene,
      );
      // [rotate(90), scale(2,1)] 先 scale(2,1) 再 rotate(90): local right=(20,0) -> (40,0) -> (0,40)
      const rsCmds = firstPathCommands(
        compileTestResult(
          makeScene([
            { kind: 'rotate', degrees: 90 },
            { kind: 'scale', x: 2, y: 1 },
          ]),
        ).scene,
      );

      expect(srCmds[0]).toEqual({ kind: 'move', to: [0, 20] });
      expect(rsCmds[0]).toEqual({ kind: 'move', to: [0, 40] });
    });

    it('负缩放反射保留精确局部锚点语义', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'scope',
            transforms: [{ kind: 'scale', x: -1, y: 1 }],
            children: [{ type: 'node', id: 'mirrored', position: [10, 0], shape: 'rectangle', width: 40, height: 20 }],
          },
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: { id: 'mirrored', anchor: 'right' } },
              { type: 'step', kind: 'line', to: [0, 100] },
            ],
          },
        ],
      }).scene;
      // local right=(30, 0) -> scale(-1, 1) -> (-30, 0)
      expect(firstPathCommands(scene)[0]).toEqual({ kind: 'move', to: [-30, 0] });
    });
  });

  describe('K16：boundaryKey 与 BoundaryStore 缓存键无碰撞且与查询顺序无关', () => {
    it('undefined 与 "shape"、字符串名与对象规格、以及 -0 与 0 参数均生成不同键', () => {
      expect(boundaryKey(undefined)).not.toBe(boundaryKey('shape'));
      expect(boundaryKey('foo:{}')).not.toBe(boundaryKey({ type: 'foo' }));
      expect(boundaryKey({ type: 'foo', params: { a: -0 } })).not.toBe(boundaryKey({ type: 'foo', params: { a: 0 } }));
    });

    it('带 circle 默认边界的节点先查 boundary:undefined 再查 boundary:"shape"（及逆序）互不串槽', () => {
      const makeOrderScene = (firstBoundary: 'shape' | undefined, secondBoundary: 'shape' | undefined): IRScene => ({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            id: 'box',
            position: [0, 0],
            shape: 'rectangle',
            boundary: 'circle',
            width: 40,
            height: 20,
          },
          {
            type: 'path',
            children: [
              {
                type: 'step',
                kind: 'move',
                to: firstBoundary
                  ? { id: 'box', anchor: 'right', boundary: firstBoundary }
                  : { id: 'box', anchor: 'right' },
              },
              { type: 'step', kind: 'line', to: [100, 0] },
            ],
          },
          {
            type: 'path',
            children: [
              {
                type: 'step',
                kind: 'move',
                to: secondBoundary
                  ? { id: 'box', anchor: 'right', boundary: secondBoundary }
                  : { id: 'box', anchor: 'right' },
              },
              { type: 'step', kind: 'line', to: [100, 20] },
            ],
          },
        ],
      });

      const pathsOf = (scene: { primitives: ReadonlyArray<ScenePrimitive> }) =>
        flattenPrimitives(scene.primitives).filter((p): p is PathPrimitive => p.type === 'path');

      const forwardPaths = pathsOf(compileTestResult(makeOrderScene(undefined, 'shape')).scene);
      const reversePaths = pathsOf(compileTestResult(makeOrderScene('shape', undefined)).scene);
      // rectangle 视觉边界 right x=20，circle 默认边界 right x=hypot(20,10)≈22.36
      const forwardDefaultMove = forwardPaths[0].commands[0];
      const forwardShapeMove = forwardPaths[1].commands[0];
      const reverseShapeMove = reversePaths[0].commands[0];
      const reverseDefaultMove = reversePaths[1].commands[0];

      expect(forwardDefaultMove.kind === 'move' ? forwardDefaultMove.to[0] : 0).toBeGreaterThan(20);
      expect(forwardShapeMove.kind === 'move' ? forwardShapeMove.to[0] : 0).toBe(20);
      expect(reverseShapeMove.kind === 'move' ? reverseShapeMove.to[0] : 0).toBe(20);
      expect(reverseDefaultMove.kind === 'move' ? reverseDefaultMove.to[0] : 0).toBeGreaterThan(20);
      expect(forwardDefaultMove).toEqual(reverseDefaultMove);
      expect(forwardShapeMove).toEqual(reverseShapeMove);
    });
  });

  describe('K18：SceneSchema.parse 后 Scope label positionMode 继承生效', () => {
    it('经 SceneSchema.parse 的路径标签继承 Scope defaults.path.label.positionMode = length', () => {
      const parsed = SceneSchema.parse({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'scope',
            defaults: { path: { label: { positionMode: 'length' } } },
            children: [
              {
                type: 'path',
                children: [
                  { type: 'step', kind: 'move', to: [0, 0] },
                  { type: 'step', kind: 'line', to: [10, 0] },
                  { type: 'step', kind: 'line', to: [110, 0] },
                ],
                label: { text: 'L', position: 0.5 },
              },
            ],
          },
        ],
      });
      const result = compileTestResult(parsed).scene;
      const textPrim = flattenPrimitives(result.primitives).find(p => p.type === 'text');
      // 按弧长中点在 x=55；若被 schema 提前填成 step 则会落在第一个转折点 x=10
      expect(textPrim?.type === 'text' ? textPrim.x : undefined).toBeCloseTo(55, 1);
    });
  });

  describe('K19：自定义 PathDefinition 保留原始扩展字段', () => {
    it('自定义路径在顶层扩展字段上的 opacity:string 不被内部样式展开污染', () => {
      let receivedPath: unknown;
      const customPath = definePath({
        name: 'custom-opacity',
        schema: PathBaseSchema.extend({ opacity: string() }),
        layout: () => ({
          boundsPoints: [
            [0, 0],
            [20, 0],
          ],
          outputInput: undefined,
        }),
        emit: ctx => {
          receivedPath = ctx.path;
          return [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [20, 0] },
              ],
              stroke: '#000',
            },
          ];
        },
      });

      const scene = {
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'path',
            kind: 'custom-opacity',
            opacity: 'half',
            style: { stroke: '#111', opacity: 0.5 },
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [20, 0] },
            ],
          },
        ],
      } as unknown as IRScene;

      compileTestResult(scene, { paths: [customPath] });
      expect(receivedPath).toBeDefined();
      expect((receivedPath as Record<string, unknown>).opacity).toBe('half');
    });

    it('增量协调中仅修改自定义路径扩展载荷字段时不会复用过期输出', () => {
      const customPath = definePath({
        name: 'custom-color-token',
        schema: PathBaseSchema.extend({ opacity: string() }),
        layout: () => ({
          boundsPoints: [
            [0, 0],
            [20, 0],
          ],
          outputInput: undefined,
        }),
        emit: ctx => {
          const token = (ctx.path as unknown as { opacity: string }).opacity;
          return [
            {
              type: 'path',
              commands: [
                { kind: 'move', to: [0, 0] },
                { kind: 'line', to: [20, 0] },
              ],
              stroke: token === 'half' ? '#111111' : '#222222',
            },
          ];
        },
      });

      const makeScene = (opacity: string) =>
        ({
          version: 1,
          type: 'scene',
          children: [
            {
              type: 'path',
              key: 'p1',
              kind: 'custom-color-token',
              opacity,
              children: [
                { type: 'step', kind: 'move', to: [0, 0] },
                { type: 'step', kind: 'line', to: [20, 0] },
              ],
            },
          ],
        }) as unknown as IRScene;

      const reconciler = new SceneReconciler({ paths: [customPath] }, { mode: 'incremental' });
      try {
        const first = reconciler.mount(makeScene('half')).compilation.result.scene;
        const firstPath = flattenPrimitives(first.primitives).find((p): p is PathPrimitive => p.type === 'path');
        expect(firstPath?.stroke).toBe('#111111');

        const second = reconciler.update({
          patched: [
            {
              kind: 'update',
              target: { kind: 'child', scopeId: reconciler.getScopeId(), index: 0 },
              input: makeScene('full').children[0],
            },
          ],
        }).compilation.result.scene;
        const secondPath = flattenPrimitives(second.primitives).find((p): p is PathPrimitive => p.type === 'path');
        expect(secondPath?.stroke).toBe('#222222');
      } finally {
        reconciler.dispose();
      }
    });
  });

  describe('K21：纯数字文本、span、label 与 pin 触发节点文本自动对比度', () => {
    it('textColor: contrast 下纯数字文本、label 与 pin 均保留计算出的主色', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            position: [0, 0],
            text: [{ text: '123', fill: 0.5 }],
            style: { fill: '#111111', textColor: 'contrast' },
            label: [{ text: '99', position: 'top', pin: { stroke: 0.5 } }],
          },
        ],
      }).scene;

      const texts = flattenPrimitives(scene.primitives).filter(p => p.type === 'text');
      expect(texts.length).toBeGreaterThanOrEqual(2);
      expect(typeof texts[0].fill).toBe('string');
      expect(texts[0].fill).not.toBe('#111111');
    });
  });

  describe('K22：稀疏行级字体在 minimum 宽度模式下不产生 NaN 几何', () => {
    it('行级只指定 font.weight 时在 textWidthMode=minimum 下仍可正常编译出有限坐标', () => {
      const scene = compileTestResult({
        version: 1,
        type: 'scene',
        children: [
          {
            type: 'node',
            position: [0, 0],
            textWidthMode: 'minimum',
            maxTextWidth: 120,
            text: [{ text: 'hello world', font: { weight: 'bold' } }],
          },
        ],
      }).scene;

      const texts = flattenPrimitives(scene.primitives).filter(p => p.type === 'text');
      expect(texts.length).toBeGreaterThanOrEqual(1);
      for (const t of texts) {
        expect(Number.isFinite(t.x)).toBe(true);
        expect(Number.isFinite(t.y)).toBe(true);
      }
    });
  });

  describe('K23：文本测量缓存键对 NUL 字符与空串/undefined 无碰撞', () => {
    it('含 NUL 字符与 family/weight/style 为 "" vs undefined 分别命中独立测量', () => {
      const inner = vi.fn((text: string) => ({ width: text.length * 8, height: 16, ascent: 12 }));
      const cached = createCachedTextMeasurer(inner);

      cached('a\0b', { size: 16, family: 'c' });
      cached('a', { size: 16, family: 'b\0c' });
      cached('x', { size: 16, family: '' });
      cached('x', { size: 16, family: undefined });
      cached('x', { size: 16, family: undefined });
      cached('x', { size: 16, weight: 0 });
      cached('x', { size: 16, weight: -0 });

      expect(inner).toHaveBeenCalledTimes(6);
    });
  });
});
