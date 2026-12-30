import { describe, expect, it, vi } from 'vitest';
import { boolean, literal, number, strictObject } from 'zod';

import type {
  CompileWarning,
  CompositeLayoutContext,
  IRChild,
  IRScene,
  LayoutChildHandle,
  LayoutProposal,
  ScenePrimitive,
  TextMeasurer,
} from '../../../../core/src';
import {
  ChildSchema,
  CompositeBaseSchema,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
} from '../../../../core/src';
import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

const fixedMeasurer: TextMeasurer = text => ({
  width: text.length * 10,
  height: 10,
  ascent: 8,
  descent: 2,
});

const resolvedResultOf = (
  context: CompositeLayoutContext,
  key: string,
  child: IRChild,
  proposal: LayoutProposal = naturalLayoutProposal,
): LayoutChildHandle => {
  const probe = context.tryLayoutChild(
    context.getOrCreateChild(key, () => child),
    proposal,
  );
  if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
  return probe.result;
};

const createLayoutDefinition = () =>
  defineComposite({
    namespace: 'test',
    type: 'layout',
    schema: CompositeBaseSchema.extend({
      namespace: literal('test'),
      type: literal('layout'),
      child: ChildSchema,
      width: number().nonnegative(),
    }),
    artifactSchema: strictObject({
      naturalWidth: number(),
      rangeWidth: number(),
    }),
    prepare: source => source,
    layout: (node, request, context) => {
      expect(request.proposal).toEqual(naturalLayoutProposal);
      expect(Object.isFrozen(request.proposal)).toBe(true);
      expect(Object.isFrozen(request.proposal.x)).toBe(true);
      expect(Object.isFrozen(request.proposal.y)).toBe(true);

      const naturalProbe = context.tryLayoutChild(
        context.getOrCreateChild('child:0', () => node.child),
        naturalLayoutProposal,
      );

      expect(naturalProbe.kind).toBe(LayoutChildProbeKind.Resolved);

      if (naturalProbe.kind === LayoutChildProbeKind.Failed) return context.raise(naturalProbe.failure);

      const ranged = resolvedResultOf(context, 'child:0', node.child, {
        x: { kind: LayoutAxisProposalKind.Range, min: 0, max: node.width },
        y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
      });

      return {
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(ranged),
          placements: [{ layout: ranged }],
          outputInput: {
            naturalWidth: context.getAllocationBounds(naturalProbe.result).width,
            rangeWidth: context.getAllocationBounds(ranged).width,
          },
        },
      };
    },
    compose: (node, chosen, context) => ({
      children: [context.placeChild(chosen.placements![0].layout)],
      artifact: chosen.outputInput,
    }),
  });

const sceneOf = (child: IRChild): IRScene => ({
  version: 1,
  type: 'scene',
  children: [child],
});

describe('布局感知复合', () => {
  it('允许对已完成的子 Scope 边界进行外部复合查询', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'scope-query',
      schema: strictObject({ namespace: literal('test'), type: literal('scope-query') }),
      prepare: source => source,
      layout: (_source, request, context) => {
        const child: IRChild = {
          type: 'scope',
          id: 'box',
          children: [{ type: 'node', position: [20, 10], layout: { minimumSize: 20, padding: 0, margin: 0 } }],
        };
        for (let index = 0; index < 2; index++) {
          expect(
            context.resolvePathTargets(resolvedResultOf(context, 'child:0', child), {
              source: { id: 'box', anchor: 'center' },
              points: [],
            }).source,
          ).toEqual([20, 10]);
        }
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: child },
        };
      },
      compose: (_source, chosen, _context) => ({ children: [chosen.outputInput] }),
    });
    compileTestResult(sceneOf({ namespace: 'test', type: 'scope-query' }), { composites: [definition] });
  });

  it('在隔离复合测量期间拒绝祖先引用', () => {
    const definition = createLayoutDefinition();
    expect(() =>
      compileTestResult(
        sceneOf({
          type: 'scope',
          id: 'outer',
          children: [
            {
              namespace: 'test',
              type: 'layout',
              width: 100,
              child: { type: 'node', position: { of: 'outer', offset: [10, 0] } },
            },
          ],
        }),
        { composites: [definition] },
      ),
    ).toThrow(/ancestor Scope.*outer/);
  });

  it('局部主题上下文共享输入所有权，测量和目标查询一致且不修改父主题', () => {
    const child = defineComposite({
      namespace: 'test',
      type: 'themed-child',
      schema: strictObject({ namespace: literal('test'), type: literal('themed-child') }),
      prepare: source => source,
      layout: (_source, request, context) => {
        const laid = resolvedResultOf(
          context,
          'target',
          {
            type: 'node',
            id: 'target',
            position: [0, 0],
            shape: 'rectangle',
            layout: {
              padding: 0,
              margin: 0,
              minimumSize: { height: 20 },
            },
          },
          request.proposal,
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_source, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'themed-parent',
      schema: strictObject({ namespace: literal('test'), type: literal('themed-parent') }),
      prepare: source => source,
      layout: (_source, request, context) => {
        const source = { namespace: 'test', type: 'themed-child' };
        const bound = context.bindChild(source, []);
        const local = context.withScope({ defaults: { node: { layout: { width: 40 } } } });
        const wide = context.withScope({ defaults: { node: { layout: { width: 80 } } } });
        const probe = local.tryLayoutChild(
          local.getOrCreateChild('child:0', () => bound),
          naturalLayoutProposal,
        );
        if (probe.kind === 'failed') return local.raise(probe.failure);
        expect(context.getAllocationBounds(probe.result).width).toBe(40);
        expect(context.getAllocationBounds(resolvedResultOf(wide, 'child:1', source)).width).toBe(80);
        expect(
          local.resolvePathTargets(probe.result, {
            source: { id: 'target', anchor: 'right' },
            points: [],
          }).source,
        ).toEqual([20, 0]);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_source, chosen, context) => ({
        children: [
          context.createScope({ defaults: { node: { layout: { width: 40 } } } }, [
            context.placeChild(chosen.placements![0].layout),
          ]),
        ],
      }),
    });
    const result = compileTestResult(sceneOf({ namespace: 'test', type: 'themed-parent' }), {
      composites: [parent, child],
    });
    const rectangles = (items: ReadonlyArray<ScenePrimitive>): Array<Extract<ScenePrimitive, { type: 'rect' }>> =>
      items.flatMap(item => (item.type === 'group' ? rectangles(item.children) : item.type === 'rect' ? [item] : []));
    expect(rectangles(result.scene.primitives).map(rect => rect.width)).toEqual([40]);
  });
  it('使用当前 Source 定位器通过 onWarn 路由复合警告', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'warning',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('warning'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_node, _layout, context) => {
        context.warn('TEST_COMPOSITE_WARNING', 'Composite warning', ['recipe', 'marks', 0, 'override']);
        return { children: [] };
      },
    });
    const warnings: Array<CompileWarning> = [];

    compileTestResult(sceneOf({ namespace: 'test', type: 'warning' }), {
      composites: [definition],
      onWarn: warning => warnings.push(warning),
    });

    expect(warnings).toEqual([
      expect.objectContaining({
        code: 'TEST_COMPOSITE_WARNING',
        message: 'Composite warning',
        path: ['children', 0, 'recipe', 'marks', 0, 'override'],
      }),
    ]);
  });

  it('保持嵌套复合警告事务性，直到回放所选探测', () => {
    const child = defineComposite({
      namespace: 'test',
      type: 'warningChild',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('warningChild'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_node, _layout, context) => {
        context.warn('TEST_PROBE_WARNING', 'Probe warning');
        return { children: [] };
      },
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'warningParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('warningParent'),
        replay: boolean(),
      }),
      prepare: source => source,
      layout: (node, request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({ namespace: 'test', type: 'warningChild' })),
          naturalLayoutProposal,
        );
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: node.replay ? [{ layout: probe.result }] : [],
            outputInput: undefined,
          },
        };
      },
      compose: (node, chosen, context) => ({
        children: node.replay ? [context.placeChild(chosen.placements![0].layout)] : [],
      }),
    });
    const discardedWarnings: Array<CompileWarning> = [];
    const replayedWarnings: Array<CompileWarning> = [];

    compileTestResult(sceneOf({ namespace: 'test', type: 'warningParent', replay: false }), {
      composites: [child, parent],
      onWarn: warning => discardedWarnings.push(warning),
    });
    compileTestResult(sceneOf({ namespace: 'test', type: 'warningParent', replay: true }), {
      composites: [child, parent],
      onWarn: warning => replayedWarnings.push(warning),
    });

    expect(discardedWarnings).toEqual([]);
    expect(replayedWarnings).toEqual([
      expect.objectContaining({ code: 'TEST_PROBE_WARNING', message: 'Probe warning' }),
    ]);
  });

  it('测量固有内容及受约束内容后回放所选结果，不执行第三次布局', () => {
    const measureText = vi.fn<TextMeasurer>(fixedMeasurer);
    const baseDefinition = createLayoutDefinition();
    let callsBeforeReplay = 0;
    const definition = {
      ...baseDefinition,
      layout: (...args: Parameters<typeof baseDefinition.layout>) => {
        const output = baseDefinition.layout(...args);
        callsBeforeReplay = measureText.mock.calls.length;
        return output;
      },
    };
    const result = compileTestResultWithArtifacts(
      sceneOf({
        namespace: 'test',
        type: 'layout',
        width: 45,
        child: {
          type: 'node',
          position: [0, 0],
          text: 'aa aa',
          style: { fill: 'transparent', stroke: 'transparent' },
          layout: { padding: 0, margin: 0 },
        },
      }),
      { composites: [definition], measureText, padding: 0 },
    );

    expect(result.scene.primitives).not.toHaveLength(0);
    expect(result.artifacts).toEqual([
      {
        namespace: 'test',
        type: 'layout',
        occurrence: { sourcePath: ['children', 0], expansionPath: [] },
        value: { naturalWidth: 50, rangeWidth: 20 },
      },
    ]);
    expect(callsBeforeReplay).toBeGreaterThan(0);
    expect(measureText).toHaveBeenCalledTimes(callsBeforeReplay);
  });

  it('将一系列 Scope 提案转发给嵌套的布局感知复合组件', () => {
    const nested = defineComposite({
      namespace: 'test',
      type: 'nestedConstraint',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('nestedConstraint'),
      }),
      artifactSchema: strictObject({
        xKind: literal(LayoutAxisProposalKind.Range),
        yMode: literal('natural'),
      }),
      prepare: source => source,
      layout: (_node, { proposal }, _context) => {
        if (
          proposal.x.kind !== LayoutAxisProposalKind.Range ||
          proposal.x.min !== 0 ||
          proposal.x.max !== 40 ||
          proposal.y.kind !== LayoutAxisProposalKind.Intrinsic ||
          proposal.y.mode !== LayoutIntrinsicMode.Natural
        ) {
          throw new Error('Expected parent proposal inside structural Scope');
        }

        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: 0, height: 0 },
            outputInput: { xKind: proposal.x.kind, yMode: proposal.y.mode },
          },
        };
      },
      compose: (_node, chosen, _context) => ({ children: [], artifact: chosen.outputInput }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'scopeConstraint',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('scopeConstraint'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(
          context,
          'child:0',
          {
            type: 'scope',
            children: [{ namespace: 'test', type: 'nestedConstraint' }],
          },
          {
            x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 40 },
            y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          },
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'scopeConstraint' }), {
      composites: [parent, nested],
    });

    expect(result.artifacts).toEqual([
      {
        namespace: 'test',
        type: 'nestedConstraint',
        occurrence: {
          sourcePath: ['children', 0],
          expansionPath: [
            { kind: 'replay', index: 0 },
            { kind: 'scopeChild', index: 0 },
          ],
        },
        value: { xKind: 'range', yMode: 'natural' },
      },
    ]);
  });

  it('拒绝重复回放放置', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'duplicateReplay',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('duplicateReplay'),
        child: ChildSchema,
      }),
      prepare: source => source,
      layout: (node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node.child);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }, { layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout), context.placeChild(chosen.placements![1].layout)],
      }),
    });

    expect(() =>
      compileTestResult(
        sceneOf({
          namespace: 'test',
          type: 'duplicateReplay',
          child: { type: 'node', position: [0, 0], text: 'A' },
        }),
        { composites: [definition] },
      ),
    ).toThrow(/Composite 'test\.duplicateReplay' at children\[0\].*may place a direct child at most once/i);
  });
});
