import type { IRNode, IRScene, IRScope } from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  CompositeBaseSchema,
  defineComposite,
  defineShape,
  naturalLayoutProposal,
  resolveShapeRegistry,
  RetikzCoreErrorCode,
} from '@retikz/core';
import { describe, expect, it, vi } from 'vitest';
import { boolean, literal, object, string } from 'zod';

import { ReconcilerMode, SceneReconciler } from '../../../src';
import { createDuplicateWarning, NamespaceStack } from '../../../src/execute';
import { orderCompileWarnings } from '../../../src/execute/shared/diagnostics';
import { readWeaveCurrent, WeaveManager } from '../../../src/weave';
import { compileTestResult } from '../../helpers/compilation';
import { flattenPrims } from '../../helpers/flatten';

describe('W01–W19 生产警告与边界加固回归测试', () => {
  describe('W01：无参 circle 对象预设解析与自定义同名覆盖', () => {
    it('无参 { type: "circle" } 与 { type: "circle", params: {} } 与字符串 "circle" 及 ellipse equal 等价', () => {
      const make = (shape: IRNode['shape']): IRScene => ({
        version: 1,
        type: 'scene',
        children: [{ type: 'node', id: 'c', position: [0, 0], shape, text: 'O' }],
      });

      const byString = compileTestResult(make('circle')).scene;
      const byObject = compileTestResult(make({ type: 'circle' })).scene;
      const byEmptyParams = compileTestResult(make({ type: 'circle', params: {} })).scene;
      const byEllipseEqual = compileTestResult(make({ type: 'ellipse', params: { circumscribe: 'equal' } })).scene;

      expect(byObject).toEqual(byString);
      expect(byEmptyParams).toEqual(byString);
      expect(byObject).toEqual(byEllipseEqual);

      // 带未知 params 的内置 circle 预设仍显式拒绝
      expect(() => compileTestResult(make({ type: 'circle', params: { radius: 10 } }))).toThrow(
        expect.objectContaining({
          message: expect.stringMatching(/Circle shape preset does not accept params/),
          cause: expect.objectContaining({ code: RetikzCoreErrorCode.Resolve }),
        }),
      );
    });

    it.each(['circle', 'diamond'] as const)(
      '显式注册自定义 %s 形状时，字符串与带参数对象形式均优先命中自定义定义与 schema',
      shapeName => {
        const receivedTags: Array<string> = [];
        const baseRect = resolveShapeRegistry().get('rectangle')!;
        const customShape = defineShape({
          ...baseRect,
          name: shapeName,
          paramsSchema: object({ tag: string().default('default-tag') }),
          *emit(rect, style, round, params) {
            receivedTags.push(String(params.tag));
            yield {
              type: 'rect',
              x: round(rect.x),
              y: round(rect.y),
              width: 77,
              height: 33,
              fill: '#123456',
              stroke: style.stroke ?? 'none',
            };
          },
        });

        for (const [shape, expectedTag] of [
          [shapeName, 'default-tag'],
          [{ type: shapeName }, 'default-tag'],
          [{ type: shapeName, params: { tag: 'custom-param' } }, 'custom-param'],
        ] as const) {
          const compiled = compileTestResult(
            {
              version: 1,
              type: 'scene',
              children: [{ type: 'node', position: [0, 0], shape, text: 'X' }],
            },
            { shapes: [customShape] },
          ).scene;
          expect(
            flattenPrims(compiled.primitives).some(
              p => p.type === 'rect' && p.width === 77 && p.height === 33 && p.fill === '#123456',
            ),
          ).toBe(true);
          expect(receivedTags.at(-1)).toBe(expectedTag);
        }
      },
    );
  });

  describe('W10：路径宿主与步骤标签公式告警路径精确区分对象、数组与步骤下标', () => {
    it('分别断言单对象宿主标签、单项数组宿主标签、多项数组宿主标签和步骤标签的诊断路径', () => {
      const texLabel = { text: [{ segments: [{ tex: 'x^2' }] }] };
      const collect = (path: IRScene['children'][number]) => {
        const warnings: Array<{ code: string; path: ReadonlyArray<string | number> }> = [];
        compileTestResult({ version: 1, type: 'scene', children: [path] }, { onWarn: w => warnings.push(w) });
        return warnings.filter(w => w.code === BuiltinCompileWarningCode.TexLowererMissing).map(w => w.path);
      };

      const baseSteps = [
        { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [100, 0] as [number, number] },
      ];
      expect(collect({ type: 'path', label: texLabel, children: baseSteps })).toEqual([['children', 0, 'label']]);
      expect(collect({ type: 'path', label: [texLabel], children: baseSteps })).toEqual([['children', 0, 'label', 0]]);
      expect(collect({ type: 'path', label: [texLabel, texLabel], children: baseSteps })).toEqual([
        ['children', 0, 'label', 0],
        ['children', 0, 'label', 1],
      ]);
      expect(
        collect({
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: [100, 0], label: texLabel },
          ],
        }),
      ).toEqual([['children', 0, 'children', 1, 'label']]);
    });
  });

  describe('W13：Weave 节点引用变更后不保留过期依赖且不重复累积对象 kind', () => {
    it('锚点节点仅改样式命中放置复用时不重复累计结构等价读取；改附属标签走重排不残留旧读取；换目标 B→C 丢弃 B', () => {
      const makeAnchorNode = (targetId: string, fill: string, labelText?: string): IRNode => ({
        type: 'node',
        id: 'consumer',
        position: {
          kind: 'anchor',
          target: { id: targetId, anchor: { side: 'right', fraction: 0.25 } },
        },
        style: { fill },
        ...(labelText === undefined ? {} : { label: { text: labelText, position: 'top' } }),
        text: 'stay',
      });
      const source: IRScene = {
        version: 1,
        type: 'scene',
        children: [
          { type: 'node', id: 'B', position: [0, 0], text: 'B' },
          { type: 'node', id: 'C', position: [100, 0], text: 'C' },
          makeAnchorNode('B', '#ef4444'),
        ],
      };
      const manager = new WeaveManager(source);
      manager.mount();
      const rootScopeId = manager.root.scopeId;

      const consumer = readWeaveCurrent(manager.root).children[2];
      const entryB = readWeaveCurrent(manager.root).children[0];
      const initialReads = readWeaveCurrent(consumer).referenceReads.length;
      const initialDepKinds = readWeaveCurrent(consumer).dependencies.get(entryB)!.length;

      // 仅修改填充颜色（不改文本与布局输入），命中局部放置复用分支并保留结构等价读取而不累计
      for (const fill of ['#22c55e', '#3b82f6', '#a855f7']) {
        const next = manager.prepareUpdate({
          patched: [
            {
              kind: 'update',
              target: { kind: 'id', scopeId: rootScopeId, id: 'consumer' },
              input: makeAnchorNode('B', fill),
            },
          ],
        });
        next.commit();
        next.finish();
      }
      expect(readWeaveCurrent(consumer).referenceReads.length).toBe(initialReads);
      expect(readWeaveCurrent(consumer).dependencies.get(entryB)!.length).toBe(initialDepKinds);

      // 仅修改附属标签（stablePlacement 为 false，placeNode 重跑），不应再叠加旧读取
      const withLabel = manager.prepareUpdate({
        patched: [
          {
            kind: 'update',
            target: { kind: 'id', scopeId: rootScopeId, id: 'consumer' },
            input: makeAnchorNode('B', '#a855f7', 'tag-1'),
          },
        ],
      });
      withLabel.commit();
      withLabel.finish();
      expect(readWeaveCurrent(consumer).referenceReads.length).toBe(initialReads);
      expect(readWeaveCurrent(consumer).dependencies.get(entryB)!.length).toBe(initialDepKinds);

      // 将 consumer 从引用 B 改到引用 C 后，依赖图中不应再残留对 B 的依赖
      const switchToC = manager.prepareUpdate({
        patched: [
          {
            kind: 'update',
            target: { kind: 'id', scopeId: rootScopeId, id: 'consumer' },
            input: makeAnchorNode('C', '#a855f7', 'tag-1'),
          },
        ],
      });
      switchToC.commit();
      switchToC.finish();
      expect(readWeaveCurrent(consumer).dependencies.has(entryB)).toBe(false);
      expect(readWeaveCurrent(entryB).consumers.has(consumer)).toBe(false);
    });
  });

  describe('W15：Weave Scope own 更新剥离结构类型意外带入的 children', () => {
    it('传入完整 IRScope 变量更新 Scope 自身属性时不保留 children 也不丢失真实子树', () => {
      const scope: IRScope = {
        type: 'scope',
        id: 'box',
        defaults: { style: { stroke: 'red' } },
        children: [{ type: 'node', id: 'inner', position: [10, 20], text: 'inside' }],
      };
      const manager = new WeaveManager({ version: 1, type: 'scene', children: [scope] });
      manager.mount();
      const fullScopeWithStaleChildren: IRScope = {
        ...scope,
        defaults: { style: { stroke: 'blue' } },
        children: [{ type: 'node', id: 'stale', position: [999, 999], text: 'should-not-stick' }],
      };
      const updated = manager.prepareUpdate({
        patched: [
          {
            kind: 'update',
            target: { kind: 'scope', scopeId: manager.getScopeId([0]) },
            input: fullScopeWithStaleChildren,
          },
        ],
      });
      updated.commit();
      updated.finish();

      const scopeEntry = readWeaveCurrent(manager.root).children[0];
      if (scopeEntry.type !== 'scope') throw new Error('expected scope');
      expect('children' in readWeaveCurrent(scopeEntry).origin.own).toBe(false);
      expect(readWeaveCurrent(scopeEntry).children).toHaveLength(1);
    });
  });

  describe('W16：重名诊断延迟格式化且保留独立快照语义', () => {
    it('同一 id 多次重名时 onDuplicate 快照互不污染，最终只输出一条包含完整路径历史的告警', () => {
      const snapshots: Array<ReadonlyArray<ReadonlyArray<string | number>>> = [];
      const collected: Array<ReturnType<typeof createDuplicateWarning>> = [];
      const stack = new NamespaceStack({
        onDuplicate: info => {
          snapshots.push(info.duplicateIrPaths);
          collected.push(createDuplicateWarning(info));
        },
      });
      for (let index = 0; index < 10; index++) {
        stack.register('dup', {
          geometry: { position: [index, 0] },
          irPath: ['children', index, 'id'],
        });
      }
      // 每次 onDuplicate 快照长度递增且旧快照不被后续 register 篡改
      expect(snapshots).toHaveLength(9);
      expect(snapshots[0]).toEqual([
        ['children', 0, 'id'],
        ['children', 1, 'id'],
      ]);
      expect(snapshots[8]).toHaveLength(10);

      const ordered = orderCompileWarnings(collected);
      expect(ordered).toHaveLength(1);
      expect(ordered[0].path).toEqual(['children', 9, 'id']);
      expect(ordered[0].message).toContain('children[0].id');
      expect(ordered[0].message).toContain('children[9].id');
      expect(Object.getOwnPropertyDescriptor(ordered[0], 'message')?.get).toBeUndefined();
    });
  });

  describe('W17：Composite 恢复多 placement 按键索引与失配校验', () => {
    it('空补丁按稳定 childKey 恢复多个 placement，并在提案失配时抛出契约错误', () => {
      const makeInput = (tag: string, mismatchProposal = false) => ({
        namespace: 'test',
        type: 'multi-restore',
        tag,
        mismatchProposal,
      });
      const def = defineComposite({
        namespace: 'test',
        type: 'multi-restore',
        schema: CompositeBaseSchema.extend({
          namespace: literal('test'),
          type: literal('multi-restore'),
          tag: string(),
          mismatchProposal: boolean().optional(),
        }),
        prepare: source => source,
        layout: (source, _req, ctx) => {
          const placements = ['a', 'b', 'c'].map((k, idx) => {
            const handle = ctx.getOrCreateChild(k, () => ({
              type: 'node' as const,
              position: [idx * 40, 0] as [number, number],
              text: k,
            }));
            const proposal =
              source.mismatchProposal && k === 'b'
                ? {
                    x: { kind: 'exact' as const, value: 80 },
                    y: naturalLayoutProposal.y,
                  }
                : naturalLayoutProposal;
            const probed = ctx.tryLayoutChild(handle, proposal);
            if (probed.kind !== 'resolved') throw new Error('expected resolved');
            return { layout: probed.result };
          });
          return {
            kind: 'layout',
            layout: { allocationBounds: { x: 0, y: 0, width: 120, height: 20 }, placements, outputInput: undefined },
          };
        },
        compose: (_source, chosen, ctx) => {
          if (ctx.canPatch) return { patches: [] };
          return { children: chosen.placements!.map(p => ctx.placeChild(p.layout)) };
        },
      });

      const reconciler = new SceneReconciler({ composites: [def] }, { mode: ReconcilerMode.Incremental });
      try {
        reconciler.mount({ version: 1, type: 'scene', children: [makeInput('v1')] });
        const restored = reconciler.update({
          patched: [
            {
              kind: 'update',
              target: { kind: 'child', scopeId: reconciler.getScopeId(), index: 0 },
              input: makeInput('v2'),
            },
          ],
        });
        expect(restored.compilation.result.scene.primitives.length).toBeGreaterThanOrEqual(3);

        // 提案失配时仍触发 retained placement requires matching proposal
        expect(() =>
          reconciler.update({
            patched: [
              {
                kind: 'update',
                target: { kind: 'child', scopeId: reconciler.getScopeId(), index: 0 },
                input: makeInput('v3', true),
              },
            ],
          }),
        ).toThrow(/matching proposal/i);
      } finally {
        reconciler.dispose();
      }
    });
  });

  it('W01 联合验证：自定义 onWarn 在增量会话中稳定接收告警', () => {
    const onWarn = vi.fn();
    const reconciler = new SceneReconciler({ onWarn }, { mode: ReconcilerMode.Incremental });
    try {
      reconciler.mount({
        version: 1,
        type: 'scene',
        children: [
          { type: 'node', id: 'dup', position: [0, 0] },
          { type: 'node', id: 'dup', position: [10, 0] },
        ],
      });
      expect(onWarn).toHaveBeenCalledTimes(1);
    } finally {
      reconciler.dispose();
    }
  });
});
