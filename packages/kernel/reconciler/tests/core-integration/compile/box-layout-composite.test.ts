import type {
  CompileWarning,
  CompositeLayoutContext,
  IRChild,
  IRScene,
  LayoutChildHandle,
  LayoutProposal,
  TextMeasurer,
} from '@retikz/core';
import {
  BuiltinCompileWarningCode,
  ChildSchema,
  CompositeBaseSchema,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
} from '@retikz/core';
import { SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { literal, number, strictObject, string } from 'zod';

import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';
import { fixtureVisual } from '../../helpers/layout-fixture';

const fixedMeasurer: TextMeasurer = text => ({
  width: text.length * 10,
  height: 10,
  ascent: 8,
  descent: 2,
});

const sceneOf = (child: IRChild): IRScene => ({
  version: 1,
  type: 'scene',
  children: [child],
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

const boxNode = (text = ''): IRChild => ({
  type: 'node',
  position: [0, 0],
  text,
  style: { fill: 'transparent', stroke: 'transparent', strokeWidth: 0 },
  layout: { padding: 0, margin: 0, minimumSize: 10 },
});

describe('盒子 Layout 综合契约', () => {
  it('分离约束分配、有界/精确槽大小和视觉边界', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'slotProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('slotProbe'),
        child: ChildSchema,
      }),
      artifactSchema: strictObject({
        allocationWidth: number(),
        allocationHeight: number(),
        slotWidth: number(),
        slotHeight: number(),
        visualWidth: number(),
      }),
      prepare: source => source,
      layout: (node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node.child, {
          x: { kind: LayoutAxisProposalKind.Range, min: 30, max: 50 },
          y: { kind: LayoutAxisProposalKind.Exact, value: 40 },
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: {
              allocationWidth: context.getAllocationBounds(laid).width,
              allocationHeight: context.getAllocationBounds(laid).height,
              slotWidth: context.getSlotSize(laid).width,
              slotHeight: context.getSlotSize(laid).height,
              visualWidth: fixtureVisual(context, laid).width,
            },
          },
        };
      },
      compose: (node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'slotProbe', child: boxNode() }), {
      composites: [definition],
      measureText: fixedMeasurer,
      padding: 0,
    });
    const artifact = result.artifacts.at(0);

    expect(artifact?.value).toEqual({
      allocationWidth: 10,
      allocationHeight: 19.2,
      slotWidth: 30,
      slotHeight: 40,
      visualWidth: 10,
    });
  });

  it('使用内在分配维度作为内在槽大小', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'intrinsicSlot',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('intrinsicSlot'),
      }),
      artifactSchema: strictObject({
        allocationWidth: number(),
        allocationHeight: number(),
        slotWidth: number(),
        slotHeight: number(),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', boxNode());
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: {
              allocationWidth: context.getAllocationBounds(laid).width,
              allocationHeight: context.getAllocationBounds(laid).height,
              slotWidth: context.getSlotSize(laid).width,
              slotHeight: context.getSlotSize(laid).height,
            },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'intrinsicSlot' }), {
      composites: [definition],
    });

    expect(result.artifacts.at(0)?.value).toEqual({
      allocationWidth: 10,
      allocationHeight: 19.2,
      slotWidth: 10,
      slotHeight: 19.2,
    });
  });

  it('保持零与不定轴不同', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'zeroProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('zeroProbe'),
      }),
      artifactSchema: strictObject({
        exactWidth: number(),
        boundedHeight: number(),
        indefiniteHeight: number(),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const exact = resolvedResultOf(context, 'child:0', boxNode(), {
          x: { kind: LayoutAxisProposalKind.Exact, value: 0 },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        });
        const bounded = resolvedResultOf(context, 'child:0', boxNode(), {
          x: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          y: { kind: LayoutAxisProposalKind.Range, min: 0, max: 0 },
        });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(exact),
            placements: [{ layout: exact }],
            outputInput: {
              exactWidth: context.getSlotSize(exact).width,
              boundedHeight: context.getSlotSize(bounded).height,
              indefiniteHeight: context.getSlotSize(exact).height,
            },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'zeroProbe' }), {
      composites: [definition],
      measureText: fixedMeasurer,
    });
    const artifact = result.artifacts.at(0);

    expect(artifact?.value).toEqual({ exactWidth: 0, boundedHeight: 0, indefiniteHeight: 19.2 });
  });

  it('将溢出的嵌套子级保留在显式分配内，并传递精确的高度而不进行缩放', () => {
    const nested = defineComposite({
      namespace: 'test',
      type: 'nestedBox',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('nestedBox'),
      }),
      artifactSchema: strictObject({
        widthKind: string(),
        heightKind: string(),
        heightSize: number(),
      }),
      prepare: source => source,
      layout: (_node, request, _context) => ({
        kind: 'layout',
        layout: {
          allocationBounds: { x: 5, y: 6, width: 20, height: 10 },
          outputInput: {
            widthKind: request.proposal.x.kind,
            heightKind: request.proposal.y.kind,
            heightSize: request.proposal.y.kind === LayoutAxisProposalKind.Exact ? request.proposal.y.value : -1,
          },
        },
      }),
      compose: (_node, chosen, _context) => ({
        children: [{ type: 'coordinate', id: 'nested-point', position: [100, 100] }],
        artifact: chosen.outputInput,
      }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'nestedParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('nestedParent'),
      }),
      artifactSchema: strictObject({
        allocationX: number(),
        allocationY: number(),
        allocationWidth: number(),
        allocationHeight: number(),
        slotWidth: number(),
        slotHeight: number(),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(
          context,
          'child:0',
          { namespace: 'test', type: 'nestedBox' },
          {
            x: { kind: LayoutAxisProposalKind.Exact, value: 80 },
            y: { kind: LayoutAxisProposalKind.Exact, value: 40 },
          },
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: {
              allocationX: context.getAllocationBounds(laid).x,
              allocationY: context.getAllocationBounds(laid).y,
              allocationWidth: context.getAllocationBounds(laid).width,
              allocationHeight: context.getAllocationBounds(laid).height,
              slotWidth: context.getSlotSize(laid).width,
              slotHeight: context.getSlotSize(laid).height,
            },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'nestedParent' }), {
      composites: [nested, parent],
      padding: 0,
    });
    const artifacts = result.artifacts;

    expect(artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: { widthKind: 'exact', heightKind: 'exact', heightSize: 40 } }),
        expect.objectContaining({
          value: {
            allocationX: 5,
            allocationY: 6,
            allocationWidth: 20,
            allocationHeight: 10,
            slotWidth: 80,
            slotHeight: 40,
          },
        }),
      ]),
    );
  });

  it('从其显式容器分配中测量空组合', () => {
    const empty = defineComposite({
      namespace: 'test',
      type: 'emptyBox',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('emptyBox'),
      }),
      prepare: source => source,
      layout: (_source, _request, _ctx) => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 2, y: 3, width: 40, height: 20 }, outputInput: undefined },
      }),
      compose: (_source, _chosen, _ctx) => ({ children: [] }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'emptyBoxParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('emptyBoxParent'),
      }),
      artifactSchema: strictObject({
        x: number(),
        y: number(),
        width: number(),
        height: number(),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'emptyBox' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: { ...context.getAllocationBounds(laid) },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'emptyBoxParent' }), {
      composites: [empty, parent],
    });

    expect(result.artifacts.at(0)?.value).toEqual({
      x: 2,
      y: 3,
      width: 40,
      height: 20,
    });
    expect(result.scene.primitives).toEqual([]);
  });

  it('将可见子溢出保留在显式分配框之外', () => {
    const leaf = defineComposite({
      namespace: 'test',
      type: 'visibleOverflowLeaf',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('visibleOverflowLeaf'),
      }),
      prepare: source => source,
      layout: (_source, _request, _ctx) => ({
        kind: 'layout',
        layout: { allocationBounds: { x: 0, y: 0, width: 10, height: 10 }, outputInput: undefined },
      }),
      compose: (_source, _chosen, _ctx) => ({
        children: [{ type: 'node', position: [100, 100], layout: { minimumSize: 10, padding: 0, margin: 0 } }],
      }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'visibleOverflowParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('visibleOverflowParent'),
      }),
      artifactSchema: strictObject({ x: number(), y: number(), width: number(), height: number() }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'visibleOverflowLeaf' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: { ...context.getAllocationBounds(laid) },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'visibleOverflowParent' }), {
      composites: [leaf, parent],
      padding: 0,
    });

    expect(result.artifacts.at(0)?.value).toEqual({
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
    expect(result.scene.layout).toEqual({ x: 95, y: 95, width: 10, height: 10 });
  });

  it('与精确宽度槽分开报告回流高度', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'exactWidthReflow',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('exactWidthReflow'),
      }),
      artifactSchema: strictObject({
        intrinsicHeight: number(),
        constrainedHeight: number(),
        slotWidth: number(),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const child = boxNode('aa aa');
        const intrinsic = resolvedResultOf(context, 'child:0', child);
        const constrained = resolvedResultOf(context, 'child:0', child, {
          x: { kind: LayoutAxisProposalKind.Exact, value: 25 },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(constrained),
            placements: [{ layout: constrained }],
            outputInput: {
              intrinsicHeight: context.getAllocationBounds(intrinsic).height,
              constrainedHeight: context.getAllocationBounds(constrained).height,
              slotWidth: context.getSlotSize(constrained).width,
            },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'exactWidthReflow' }), {
      composites: [definition],
      measureText: fixedMeasurer,
      padding: 0,
    });
    const artifact = result.artifacts.at(0);
    if (artifact === undefined) throw new Error('Expected exact width artifact');

    const value = artifact.value;

    expect(value.slotWidth).toBe(25);
    expect(value.constrainedHeight).toBeGreaterThan(value.intrinsicHeight);
  });

  it('在提供者破坏父槽之前分离并冻结嵌套约束', () => {
    let mutationSucceeded = true;
    let receivedFrozenConstraint = false;
    const nested = defineComposite({
      namespace: 'test',
      type: 'constraintMutator',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('constraintMutator'),
      }),
      prepare: source => source,
      layout: (_node, request, _context) => {
        const xProposal = request.proposal.x;
        receivedFrozenConstraint = Object.isFrozen(request.proposal) && Object.isFrozen(xProposal);
        mutationSucceeded = Reflect.set(xProposal, 'value', -5);

        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_node, _chosen, _context) => ({ children: [] }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'constraintOwner',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('constraintOwner'),
      }),
      artifactSchema: strictObject({ slotWidth: number() }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(
          context,
          'child:0',
          { namespace: 'test', type: 'constraintMutator' },
          {
            x: { kind: LayoutAxisProposalKind.Exact, value: 20 },
            y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          },
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: { slotWidth: context.getSlotSize(laid).width },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'constraintOwner' }), {
      composites: [nested, parent],
    });

    expect(receivedFrozenConstraint).toBe(true);
    expect(mutationSucceeded).toBe(false);
    expect(result.artifacts.at(0)?.value).toEqual({ slotWidth: 20 });
  });

  it('标准化槽大小中的负零', () => {
    let slotWidth = Number.NaN;
    const definition = defineComposite({
      namespace: 'test',
      type: 'negativeZeroSlot',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('negativeZeroSlot'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', boxNode(), {
          x: { kind: LayoutAxisProposalKind.Exact, value: -0 },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        });
        slotWidth = context.getSlotSize(laid).width;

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

    compileTestResult(sceneOf({ namespace: 'test', type: 'negativeZeroSlot' }), { composites: [definition] });

    expect(slotWidth).toBe(0);
    expect(Object.is(slotWidth, -0)).toBe(false);
  });

  it('用规范变换和裁剪语义包装回放根', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'clippedReplay',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('clippedReplay'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', boxNode());
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [
              {
                layout: laid,
                environment: { transforms: [{ kind: 'translate', x: 10, y: 20 }] },
                clip: { kind: 'rect', params: { x: 8, y: 18, width: 4, height: 4 } },
              },
            ],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'clippedReplayParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('clippedReplayParent'),
      }),
      artifactSchema: strictObject({ width: number(), height: number() }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'clippedReplay' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: {
              width: context.getAllocationBounds(laid).width,
              height: context.getAllocationBounds(laid).height,
            },
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'clippedReplayParent' }), {
      composites: [definition, parent],
      padding: 0,
    });
    const primitive = result.scene.primitives[0];

    expect(result.scene.resources).toEqual({
      paints: [],
      clips: [
        expect.objectContaining({
          kind: 'clip',
          id: result.scene.resources.clips[0].id,
          path: {
            commands: [
              { kind: 'move', to: [8, 18] },
              { kind: 'line', to: [12, 18] },
              { kind: 'line', to: [12, 22] },
              { kind: 'line', to: [8, 22] },
              { kind: 'close' },
            ],
            fillRule: 'nonzero',
          },
        }),
      ],
    });
    expect(primitive).toMatchObject({
      type: 'group',
      clipRef: result.scene.resources.clips[0].id,
    });
    expect(primitive).not.toHaveProperty('transforms');

    if (primitive.type !== 'group') throw new Error('expected replay clip group');

    expect(primitive.children[0]).toMatchObject({
      type: 'group',
      transforms: [{ kind: 'translate', x: 10, y: 20 }],
    });

    const allocation = result.artifacts.at(0)?.value;

    expect(allocation?.width).toBe(10);
    expect(allocation?.height).toBeCloseTo(19.2);
    expect(result.scene.layout).toEqual({ x: 8, y: 18, width: 4, height: 4 });
  });

  it('不为空或完全裁剪的回放包装器注入原点边界', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'invisibleReplayWrappers',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('invisibleReplayWrappers'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const empty = resolvedResultOf(context, 'child:0', {
          type: 'coordinate',
          id: 'empty-coordinate',
          position: [20, 20],
        });
        const clipped = resolvedResultOf(context, 'child:1', boxNode());

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(empty),
            placements: [
              { layout: empty, clip: { kind: 'rect', params: { x: -10, y: -10, width: 5, height: 5 } } },
              { layout: clipped, clip: { kind: 'rect', params: { x: 20, y: 20, width: 5, height: 5 } } },
            ],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({
        children: [
          context.placeChild(chosen.placements![0].layout),
          context.placeChild(chosen.placements![1].layout),
          { ...boxNode(), position: [100, 100] },
        ],
      }),
    });

    const result = compileTestResult(sceneOf({ namespace: 'test', type: 'invisibleReplayWrappers' }), {
      composites: [definition],
      padding: 0,
    });

    expect(result.scene.layout).toEqual({ x: 95, y: 90.4, width: 10, height: 19.2 });
  });

  it('支持在回放包装器中应用变换和裁剪', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'detachedReplayWrapper',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('detachedReplayWrapper'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', boxNode());
        const transforms = [{ kind: 'translate' as const, x: 5, y: 6 }];
        const clip = { kind: 'rect' as const, params: { x: -2, y: -2, width: 4, height: 4 } };

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid, environment: { transforms }, clip }],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => {
        const replay = context.placeChild(chosen.placements![0].layout);
        return { children: [replay] };
      },
    });

    const result = compileTestResult(sceneOf({ namespace: 'test', type: 'detachedReplayWrapper' }), {
      composites: [definition],
      padding: 0,
    });

    const primitive = result.scene.primitives[0];

    expect(primitive).toMatchObject({
      type: 'group',
      clipRef: result.scene.resources.clips[0].id,
    });

    if (primitive.type !== 'group') throw new Error('expected replay clip group');

    expect(primitive.children[0]).toMatchObject({
      type: 'group',
      transforms: [{ kind: 'translate', x: 5, y: 6 }],
    });
    expect(result.scene.resources.clips[0]).toMatchObject({
      kind: 'clip',
      path: {
        commands: [
          { kind: 'move', to: [-2, -2] },
          { kind: 'line', to: [2, -2] },
          { kind: 'line', to: [2, 2] },
          { kind: 'line', to: [-2, 2] },
          { kind: 'close' },
        ],
        fillRule: 'nonzero',
      },
    });
  });

  it.each([
    ['non-finite transform', { transforms: [{ kind: 'translate', x: Number.NaN, y: 0 }] }],
    ['invalid clip', { clip: { kind: 'rect', params: { x: 0, y: 0, width: -1, height: 10 } } }],
  ])('拒绝无效的回放几何体：%s', (_name, wrapper) => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'invalidReplayWrapper',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('invalidReplayWrapper'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', boxNode());
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [
              {
                layout: laid,
                ...('clip' in wrapper ? { clip: wrapper.clip as never } : { environment: wrapper as never }),
              },
            ],
            outputInput: undefined,
          },
        };
      },
      compose: (_node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    expect(() =>
      compileTestResult(sceneOf({ namespace: 'test', type: 'invalidReplayWrapper' }), {
        composites: [definition],
      }),
    ).toThrow(/(non-finite bounds|clip.*failed schema validation)/i);
  });

  it.each([
    null,
    { x: { kind: 'intrinsic', mode: 'natural' } },
    { x: { kind: 'range', min: 20, max: 10 }, y: { kind: 'intrinsic', mode: 'natural' } },
    { x: { kind: 'exact', value: Number.NaN }, y: { kind: 'intrinsic', mode: 'natural' } },
    { x: { kind: 'intrinsic', mode: 'natural' }, y: { kind: 'range', min: 0, max: Number.POSITIVE_INFINITY } },
  ])('拒绝复合出现的无效双轴建议 %o', proposal => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'invalidBoxConstraint',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('invalidBoxConstraint'),
      }),
      prepare: source => source,
      layout: (_node, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => boxNode()),
          proposal as never,
        );
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_node, _chosen, _context) => ({ children: [] }),
    });

    expect(() =>
      compileTestResult(sceneOf({ namespace: 'test', type: 'invalidBoxConstraint' }), { composites: [definition] }),
    ).toThrow(/test\.invalidBoxConstraint.*children\[0\].*(proposal|axis|finite|min|max)/i);
  });

  it.each([
    { x: 0, y: 0, width: -1, height: 10 },
    { x: Number.MAX_VALUE, y: 0, width: Number.MAX_VALUE, height: 10 },
  ])('在发布输出之前拒绝无效的显式分配：%o', allocationBounds => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'invalidAllocation',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('invalidAllocation'),
      }),
      prepare: source => source,
      layout: () => ({ kind: 'layout', layout: { allocationBounds, outputInput: undefined } }),
      compose: () => ({ children: [boxNode()] }),
    });

    expect(() =>
      compileTestResult(sceneOf({ namespace: 'test', type: 'invalidAllocation' }), { composites: [definition] }),
    ).toThrow(/test\.invalidAllocation.*children\[0\].*allocation/i);
  });

  it('在验证和发布之前对动态显式分配字段进行快照', () => {
    let widthReads = 0;
    const allocationBounds = new Proxy(
      { x: 0, y: 0, width: 20, height: 10 },
      {
        get: (target, property, receiver) => {
          if (property === 'width') {
            widthReads += 1;
            return widthReads <= 3 ? 20 : Number.NaN;
          }

          return Reflect.get(target, property, receiver);
        },
      },
    );
    const child = defineComposite({
      namespace: 'test',
      type: 'dynamicAllocationChild',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('dynamicAllocationChild'),
      }),
      prepare: source => source,
      layout: () => ({ kind: 'layout', layout: { allocationBounds, outputInput: undefined } }),
      compose: () => ({ children: [boxNode()] }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'dynamicAllocationParent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('dynamicAllocationParent'),
      }),
      artifactSchema: strictObject({ width: number() }),
      prepare: source => source,
      layout: (_node, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'dynamicAllocationChild' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: 0, y: 0, width: 0, height: 0 },
            outputInput: { width: context.getAllocationBounds(laid).width },
          },
        };
      },
      compose: (_node, chosen, _context) => ({ children: [], artifact: chosen.outputInput }),
    });

    const result = compileTestResultWithArtifacts(sceneOf({ namespace: 'test', type: 'dynamicAllocationParent' }), {
      composites: [child, parent],
    });

    expect(result.artifacts.at(0)?.value).toEqual({ width: 20 });
    expect(widthReads).toBe(1);
  });

  it('对更改后的布局感知组合使用完整回退，并匹配新的编译', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'runtimeBox',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('runtimeBox'),
        x: number(),
      }),
      prepare: source => source,
      layout: (node, request, context) => {
        const laid = resolvedResultOf(
          context,
          'child:0',
          {
            type: 'scope',
            children: [
              { ...boxNode(), id: 'duplicate' },
              { ...boxNode(), id: 'duplicate' },
            ],
          },
          {
            x: { kind: LayoutAxisProposalKind.Exact, value: 20 },
            y: { kind: LayoutAxisProposalKind.Exact, value: 20 },
          },
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: { x: node.x, y: 0, width: 20, height: 20 },
            placements: [{ layout: laid, environment: { transforms: [{ kind: 'translate', x: node.x, y: 0 }] } }],
            outputInput: undefined,
          },
        };
      },
      compose: (node, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const initial = sceneOf({ namespace: 'test', type: 'runtimeBox', x: 0 });
    const next = sceneOf({ namespace: 'test', type: 'runtimeBox', x: 30 });
    const options = { composites: [definition], onWarn: () => {} };
    const session = new SceneReconciler(options);
    session.mount(initial);

    const result = session.replace(next);
    const artifact = session.read();
    const freshDiagnostics: Array<CompileWarning> = [];
    const freshResult = compileTestResult(next, {
      composites: [definition],
      onWarn: warning => freshDiagnostics.push(warning),
    });

    expect(result.revision).toBe(1);
    expect(artifact.compilation).toMatchObject({
      result: freshResult,
      diagnostics: freshDiagnostics,
    });
    expect(artifact.compilation.diagnostics.map(warning => warning.code)).toContain(
      BuiltinCompileWarningCode.DuplicateNodeId,
    );

    // 增量模式下真实 update 布局感知组合，验证更新结果及未变兄弟保留
    const sibling: IRChild = { type: 'node', id: 'sibling', position: [120, 0], text: 'S' };
    const incInitial: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'test', type: 'runtimeBox', x: 0 }, sibling],
    };
    const incNext: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'test', type: 'runtimeBox', x: 30 }, sibling],
    };
    const incSession = new SceneReconciler(options, { mode: 'incremental' });
    const mounted = incSession.mount(incInitial);
    const rootScopeId = incSession.getScopeId();
    const beforeSibling = mounted.compilation.result.scene.primitives[1];
    const incResult = incSession.update(
      {
        patched: [
          {
            kind: 'update',
            target: { kind: 'child', scopeId: rootScopeId, index: 0 },
            input: { namespace: 'test', type: 'runtimeBox', x: 30 },
          },
        ],
      },
      mounted,
    );
    expect(incResult.revision).toBe(1);
    expect(incResult.compilation.result).toEqual(compileTestResult(incNext, options));
    expect(incResult.compilation.result.scene.primitives[1]).toBe(beforeSibling);
    expect(incResult.compilation.diagnostics.map(warning => warning.code)).toContain(
      BuiltinCompileWarningCode.DuplicateNodeId,
    );
  });
});
