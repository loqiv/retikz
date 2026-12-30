import { CompositeBaseSchema, defineComposite, LayoutChildProbeKind, naturalLayoutProposal } from '@retikz/core';
import type { CssColorValue, IRScene, PathPrimitive, RectPrimitive, ScenePrimitive, TextPrimitive } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import type { CompileOptions } from '../../src/execute';
import { ReconcilerMode, SceneReconciler } from '../../src/reconcile';
import { compileTestResult } from '../helpers/compilation';
import { flattenPrims } from '../helpers/flatten';

const findRect = (primitives: ReadonlyArray<ScenePrimitive>, id?: string): RectPrimitive | undefined => {
  for (const primitive of primitives) {
    if (primitive.type === 'rect' && (id === undefined || primitive.id === id)) return primitive;
    if (primitive.type === 'group') {
      if (id !== undefined && primitive.id === id) {
        const inner = findRect(primitive.children);
        if (inner !== undefined) return inner;
      }
      const nested = findRect(primitive.children, id);
      if (nested !== undefined) return nested;
    }
  }
  return undefined;
};

const findPath = (primitives: ReadonlyArray<ScenePrimitive>): PathPrimitive | undefined =>
  flattenPrims(primitives).find((primitive): primitive is PathPrimitive => primitive.type === 'path');

const findText = (primitives: ReadonlyArray<ScenePrimitive>, text: string): TextPrimitive | undefined =>
  flattenPrims(primitives).find(
    (primitive): primitive is TextPrimitive =>
      primitive.type === 'text' && primitive.lines.some(line => line.text === text),
  );

describe('ADR-007 Reconciler / Weave 主题默认样式级联与重置', () => {
  it('T07-04 & PG-B5: Composite 内部 Scope.defaults.reset 仅清除 Scope 链路并回落 theme.defaults', () => {
    const wrappedBox = defineComposite({
      namespace: 'test',
      type: 'resetInsideComposite',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('resetInsideComposite') }),
      prepare: source => source,
      layout: (_value, _request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('inner', () => ({
            type: 'scope',
            defaults: { reset: true },
            children: [{ type: 'node', id: 'inside', position: [0, 0], text: 'In' }],
          })),
          naturalLayoutProposal,
        );
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
      }),
    });

    const ir: IRScene = {
      type: 'scene',
      version: 1,
      theme: {
        defaults: {
          node: { style: { fill: '#ddeeff', stroke: '#1e3a8a' } },
        },
      },
      children: [
        {
          type: 'scope',
          defaults: {
            node: { style: { fill: '#ff0000' } },
          },
          children: [
            { type: 'node', id: 'outside', position: [-60, 0], text: 'Out' },
            { namespace: 'test', type: 'resetInsideComposite' },
          ],
        },
      ],
    };

    const scene = compileTestResult(ir, { composites: [wrappedBox] }).scene;
    expect(findRect(scene.primitives, 'outside')?.fill).toBe('#ff0000');
    expect(findRect(scene.primitives, 'inside')?.fill).toBe('#ddeeff');
    expect(findRect(scene.primitives, 'inside')?.stroke).toBe('#1e3a8a');
  });

  it('T07-07: theme.defaults 配置 path.mark、node.label.distance 与 path.label.distance/gap 端到端编译生效', () => {
    const ir: IRScene = {
      type: 'scene',
      version: 1,
      theme: {
        tokens: { spacing: 5 },
        defaults: {
          node: { label: { distance: '$spacing.xl' } },
          path: {
            label: { distance: '$spacing.md', gap: '$spacing.lg' },
            mark: { shape: 'circle', color: '#16a34a', scale: 1.5 },
          },
        },
      },
      children: [
        { type: 'node', id: 'A', position: [0, 0], label: { text: 'Cap', position: 'right' } },
        {
          type: 'path',
          marks: [{ position: 0.5 }],
          label: { text: 'Edge', side: 'top' },
          children: [
            { type: 'step', kind: 'move', to: [0, 50] },
            { type: 'step', kind: 'line', to: [100, 50] },
          ],
        },
      ],
    };

    const scene = compileTestResult(ir).scene;
    const flat = flattenPrims(scene.primitives);
    expect(flat.some(primitive => primitive.type === 'ellipse' && primitive.fill === '#16a34a')).toBe(true);
    expect(findText(scene.primitives, 'Cap')).toBeDefined();
    expect(findText(scene.primitives, 'Edge')).toBeDefined();

    // 类型级契约：CompileOptions 已彻底移除 labelDistance
    const invalidCompileOptions: CompileOptions = {
      // @ts-expect-error CompileOptions.labelDistance removed in ADR-007
      labelDistance: 12,
    };
    expect(invalidCompileOptions).toBeDefined();
  });

  it('T07-10: Incremental Weave 会话在 replace 更新 theme.defaults/tokens.spacing 及 update 切换 Scope.reset 时与全量编译完全等价且复用无关兄弟节点', () => {
    let siblingCompiles = 0;
    const countedSibling = defineComposite({
      namespace: 'test',
      type: 'countedSibling',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('countedSibling') }),
      prepare: source => source,
      layout: (_value, _request, context) => {
        siblingCompiles += 1;
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('leaf', () => ({ type: 'node', id: 'sib', position: [-120, 0], text: 'S' })),
          naturalLayoutProposal,
        );
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
      }),
    });

    const makeScene = (
      nodeFill: CssColorValue,
      pathStroke: CssColorValue,
      spacingBase: number,
      resetInner: boolean,
    ): IRScene => ({
      type: 'scene',
      version: 1,
      theme: {
        tokens: { spacing: spacingBase },
        defaults: {
          node: { style: { fill: nodeFill }, label: { distance: '$spacing.lg' } },
          path: { style: { stroke: pathStroke } },
        },
      },
      children: [
        { namespace: 'test', type: 'countedSibling', key: 'sib-comp' },
        { type: 'node', id: 'n1', key: 'n1', position: [0, 0], text: 'N', label: { text: 'L' } },
        {
          type: 'scope',
          key: 'outer-scope',
          defaults: { node: { style: { fill: '#f97316', stroke: '#333333' } } },
          children: [
            {
              type: 'scope',
              key: 'inner-scope',
              ...(resetInner ? { defaults: { reset: true } } : {}),
              children: [{ type: 'node', id: 'n2', key: 'n2', position: [80, 0], text: 'R' }],
            },
          ],
        },
        {
          type: 'path',
          key: 'p1',
          children: [
            { type: 'step', kind: 'move', to: [0, 40] },
            { type: 'step', kind: 'line', to: [80, 40] },
          ],
        },
      ],
    });

    const compileOptions = { composites: [countedSibling] };
    const reconciler = new SceneReconciler(compileOptions, { mode: ReconcilerMode.Incremental });

    const scene1 = makeScene('#eef2ff', '#1d4ed8', 4, false);
    const first = reconciler.mount(scene1).compilation.result.scene;
    expect(first).toEqual(compileTestResult(scene1, compileOptions).scene);
    expect(findRect(first.primitives, 'n2')?.fill).toBe('#f97316');

    const innerScopeId = reconciler.getScopeId([2, 0]);

    // Incremental update：切换内层 Scope 的 reset: false -> true，与全量编译完全等价且不重编无关兄弟
    const scene2 = makeScene('#eef2ff', '#1d4ed8', 4, true);
    const beforeResetUpdate = siblingCompiles;
    const updatedToReset = reconciler.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: innerScopeId },
          input: (scene2.children[2] as Extract<IRScene['children'][number], { type: 'scope' }>).children[0],
        },
      ],
    }).compilation.result.scene;
    expect(siblingCompiles).toBe(beforeResetUpdate);
    expect(updatedToReset).toEqual(compileTestResult(scene2, compileOptions).scene);
    expect(findRect(updatedToReset.primitives, 'n2')?.fill).toBe('#eef2ff');

    // Incremental update：再切回 reset: false
    const beforeRestoreUpdate = siblingCompiles;
    const updatedBack = reconciler.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: innerScopeId },
          input: (scene1.children[2] as Extract<IRScene['children'][number], { type: 'scope' }>).children[0],
        },
      ],
    }).compilation.result.scene;
    expect(siblingCompiles).toBe(beforeRestoreUpdate);
    expect(updatedBack).toEqual(compileTestResult(scene1, compileOptions).scene);
    expect(findRect(updatedBack.primitives, 'n2')?.fill).toBe('#f97316');

    // replace 更新 theme.defaults 与 tokens.spacing，与全量编译完全等价
    const scene3 = makeScene('#fef2f2', '#dc2626', 6, true);
    const replaced = reconciler.replace(scene3).compilation.result.scene;
    expect(replaced).toEqual(compileTestResult(scene3, compileOptions).scene);
    expect(findRect(replaced.primitives, 'n1')?.fill).toBe('#fef2f2');
    expect(findRect(replaced.primitives, 'n2')?.fill).toBe('#fef2f2');
    expect(findPath(replaced.primitives)?.stroke).toBe('#dc2626');
    reconciler.dispose();
  });

  it('defaults.position.distance 在 Node、Coordinate、Scope reset 与 Scope at-translate 上与 Weave 增量更新完全等价', () => {
    const makeDistanceScene = (themeDistance: number, scopeDistance: number, resetInner = false): IRScene => ({
      version: 1,
      type: 'scene',
      theme: { defaults: { position: { distance: themeDistance } } },
      children: [
        { type: 'node', id: 'origin', position: [0, 0] },
        { type: 'coordinate', id: 'coord', position: { direction: 'right', of: 'origin' } },
        { type: 'node', id: 'afterCoord', position: { direction: 'bottom', of: 'coord' } },
        {
          type: 'scope',
          id: 'group',
          defaults: { position: { distance: scopeDistance } },
          children: [
            { type: 'coordinate', id: 'innerCoord', position: { direction: 'right', of: 'origin' } },
            { type: 'node', id: 'innerNode', position: { direction: 'right', of: 'origin' } },
            {
              type: 'scope',
              id: 'resetGroup',
              ...(resetInner ? { defaults: { reset: ['position'] } } : {}),
              children: [{ type: 'node', id: 'resetNode', position: { direction: 'bottom', of: 'origin' } }],
            },
            {
              type: 'scope',
              transforms: [{ kind: 'at-translate', direction: 'bottom', of: 'innerCoord' }],
              children: [{ type: 'node', id: 'translated', position: [0, 0] }],
            },
          ],
        },
      ],
    });

    const scene1 = makeDistanceScene(30, 50, false);
    const reconciler = new SceneReconciler({}, { mode: ReconcilerMode.Incremental });
    const mounted = reconciler.mount(scene1).compilation.result.scene;
    expect(mounted).toEqual(compileTestResult(scene1).scene);
    const mountedInnerX = findRect(mounted.primitives, 'innerNode')!.x;

    // 增量 update：直接更新 Scope.defaults.nodeDistance（50 -> 80），方向定位 Node、Coordinate 与嵌套 Scope at-translate 均与全量一致
    const scene2 = makeDistanceScene(30, 80, false);
    const groupScopeId = reconciler.getScopeId([3]);
    const updatedScope = reconciler.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: groupScopeId },
          input: scene2.children[3] as Extract<IRScene['children'][number], { type: 'scope' }>,
        },
      ],
    }).compilation.result.scene;
    expect(updatedScope).toEqual(compileTestResult(scene2).scene);
    expect(findRect(updatedScope.primitives, 'innerNode')!.x - mountedInnerX).toBe(30);

    // 增量 update：切换内层 Scope 的 reset: false -> true，方向定位 Node 回落到 theme.defaults.nodeDistance (30)
    const scene2Reset = makeDistanceScene(30, 80, true);
    const resetScopeId = reconciler.getScopeId([3, 2]);
    const updatedReset = reconciler.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: resetScopeId },
          input: (scene2Reset.children[3] as Extract<IRScene['children'][number], { type: 'scope' }>).children[2],
        },
      ],
    }).compilation.result.scene;
    expect(updatedReset).toEqual(compileTestResult(scene2Reset).scene);
    expect(findRect(updatedReset.primitives, 'resetNode')!.y - findRect(updatedScope.primitives, 'resetNode')!.y).toBe(
      -50,
    );

    // 增量 replace：更新 theme.defaults.nodeDistance（30 -> 45）
    const scene3 = makeDistanceScene(45, 80, true);
    const replacedTheme = reconciler.replace(scene3).compilation.result.scene;
    expect(replacedTheme).toEqual(compileTestResult(scene3).scene);
    reconciler.dispose();
  });

  it('Composite environment.scopes[].transforms 的 at-translate 继承 defaults.nodeDistance 并解析主题 $spacing.*', () => {
    let defaultProbeWidth = 0;
    let tokenProbeHeight = 0;
    const defaultScopeTransforms = [{ kind: 'at-translate' as const, direction: 'right' as const, of: 'base' }];
    const tokenScopeTransforms = [
      { kind: 'at-translate' as const, direction: 'bottom' as const, of: 'base', distance: '$spacing.xl' as const },
    ];
    const envTranslateComposite = defineComposite({
      namespace: 'test',
      type: 'envTranslate',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('envTranslate') }),
      prepare: source => source,
      layout: (_value, _request, context) => {
        const defaultProbe = context.tryLayoutChild(
          context.getOrCreateChild('defaultChild', () => ({
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'base' } },
            ],
          })),
          naturalLayoutProposal,
          { scopes: [{ transforms: defaultScopeTransforms }] },
        );
        if (defaultProbe.kind === LayoutChildProbeKind.Failed) return context.raise(defaultProbe.failure);
        defaultProbeWidth = context.getAllocationBounds(defaultProbe.result).width;

        const tokenProbe = context.tryLayoutChild(
          context.getOrCreateChild('tokenChild', () => ({
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'base' } },
            ],
          })),
          naturalLayoutProposal,
          { scopes: [{ transforms: tokenScopeTransforms }] },
        );
        if (tokenProbe.kind === LayoutChildProbeKind.Failed) return context.raise(tokenProbe.failure);
        tokenProbeHeight = context.getAllocationBounds(tokenProbe.result).height;

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(defaultProbe.result),
            placements: [{ layout: defaultProbe.result }, { layout: tokenProbe.result }],
            outputInput: { defaultLayout: defaultProbe.result, tokenLayout: tokenProbe.result },
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ transforms: defaultScopeTransforms }, [
            context.placeChild(chosen.outputInput.defaultLayout),
          ]),
          context.createScope({ transforms: tokenScopeTransforms }, [
            context.placeChild(chosen.outputInput.tokenLayout),
          ]),
        ],
      }),
    });

    const ir: IRScene = {
      version: 1,
      type: 'scene',
      theme: {
        tokens: { spacing: 10 },
        defaults: { position: { distance: 70 } },
      },
      children: [
        { type: 'coordinate', id: 'base', position: [0, 0] },
        {
          type: 'scope',
          defaults: { position: { distance: 55 } },
          children: [{ namespace: 'test', type: 'envTranslate' }],
        },
      ],
    };

    const scene = compileTestResult(ir, { composites: [envTranslateComposite] }).scene;
    expect(scene.primitives.length).toBeGreaterThan(0);
    // 继承外层 Scope 的 defaults.nodeDistance = 55（局部 [0,0] 到世界 base=[0,0] 距离即平移量 55）
    expect(defaultProbeWidth).toBe(55);
    // $spacing.xl = 4 * tokens.spacing (10) = 40
    expect(tokenProbeHeight).toBe(40);
  });
});
