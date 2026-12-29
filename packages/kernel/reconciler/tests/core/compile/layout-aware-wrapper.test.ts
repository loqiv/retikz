import { describe, expect, it } from 'vitest';
import { boolean, literal, number, strictObject } from 'zod';

import type {
  CompositeCompileChild,
  CompositeLayoutContext,
  IRAnimationTrack,
  IRChild,
  IRPaint,
  IRScene,
  LayoutChildHandle,
  LayoutProposal,
  ScenePrimitive,
} from '../../../../core/src';
import {
  BuiltinCompileWarningCode,
  ChildSchema,
  CompositeBaseSchema,
  defineClip,
  definePath,
  PathBaseSchema,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
} from '../../../../core/src';
import { formatCompileOccurrence } from '../../../src/execute';
import { compileScene } from '../../../src/execute';
import { CompositeCompileState, createCompileRuntime } from '../../../src/execute/runtime';
import { createCompositeScopeChild } from '../../../src/execute/traverse/composite/handle';
import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';
import { emptyFixtureLayout, fixtureVisual } from '../../helpers/layout-fixture';
import { sceneRectangles } from '../../helpers/scene-rectangles';

const scene = (children: IRScene['children']): IRScene => ({
  version: 1,
  type: 'scene',
  children,
});

const node = (id: string, position: readonly [number, number] = [0, 0]): IRChild => ({
  type: 'node',
  id,
  position: [...position],
  layout: { minimumSize: 8, padding: 0, margin: 0 },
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

const groups = (primitives: ReadonlyArray<ScenePrimitive>): Array<Extract<ScenePrimitive, { type: 'group' }>> => {
  const output: Array<Extract<ScenePrimitive, { type: 'group' }>> = [];

  const visit = (primitive: ScenePrimitive): void => {
    if (primitive.type !== 'group') return;
    output.push(primitive);
    primitive.children.forEach(visit);
  };

  primitives.forEach(visit);

  return output;
};

const fade: IRAnimationTrack = {
  property: 'opacity',
  keyframes: [
    { at: 0, value: 0 },
    { at: 1, value: 1 },
  ],
  duration: 200,
};

describe('布局感知复合运行时包装树', () => {
  it('通过单个 Scope 包装器将父提案转发到其布局感知的子提案', () => {
    let receivedProposal: LayoutProposal | undefined;
    const leaf = defineComposite({
      namespace: 'test',
      type: 'proposalLeaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('proposalLeaf') }),
      prepare: source => source,
      layout: (_value, request, _context) => {
        receivedProposal = request.proposal;
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_value, _chosen, _context) => ({ children: [] }),
    });
    const wrapper = defineComposite({
      namespace: 'test',
      type: 'proposalWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('proposalWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'scope',
            defaults: { node: { label: { font: { size: 12 } } }, path: { label: { font: { size: 12 } } } },
            children: [{ namespace: 'test', type: 'proposalLeaf' }],
          })),
          {
            x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 40 },
            y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          },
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
      compose: (_value, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    compileTestResult(scene([{ namespace: 'test', type: 'proposalWrapper' }]), {
      composites: [leaf, wrapper],
      padding: 0,
    });

    expect(receivedProposal).toEqual({
      x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 40 },
      y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
    });
    expect(Object.isFrozen(receivedProposal)).toBe(true);
    expect(Object.isFrozen(receivedProposal?.x)).toBe(true);
    expect(Object.isFrozen(receivedProposal?.y)).toBe(true);
  });

  const derivedPath = definePath({
    name: 'derived',
    schema: PathBaseSchema.extend({ kind: literal('derived') }),
    layout: ctx => {
      const part = ctx.layoutStroke({
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: { id: 'A' } },
        ],
      });
      return part ? { boundsPoints: part.boundsPoints, outputInput: part } : null;
    },
    emit: (ctx, part) => ctx.emitPart(part),
  });
  const namedConsumers: Array<[string, IRChild]> = [
    [
      'derived path',
      {
        type: 'path',
        kind: 'derived',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'line', to: [2, 0] },
        ],
      },
    ],
    [
      'arc.center',
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'arc', center: { id: 'A' }, startAngle: 0, endAngle: 90, radius: 5 },
        ],
      },
    ],
    [
      'rectangle.from',
      {
        type: 'path',
        children: [
          { type: 'step', kind: 'move', to: [0, 0] },
          { type: 'step', kind: 'rectangle', from: { id: 'A' }, to: [40, 10] },
        ],
      },
    ],
    ['position.target', { type: 'scope', position: { kind: 'anchor', target: { id: 'A' } }, children: [node('box')] }],
    [
      'offset-translate.of',
      { type: 'scope', transforms: [{ kind: 'offset-translate', of: 'A' }], children: [node('box')] },
    ],
    [
      'at-translate.of',
      { type: 'scope', transforms: [{ kind: 'at-translate', of: 'A', direction: 'right' }], children: [node('box')] },
    ],
    [
      'polar-translate.origin',
      {
        type: 'scope',
        transforms: [{ kind: 'polar-translate', origin: { origin: 'A', angle: 30, radius: 2 }, angle: 60, radius: 5 }],
        children: [node('box')],
      },
    ],
    [
      'between-translate.between',
      {
        type: 'scope',
        transforms: [{ kind: 'between-translate', between: [[0, 0], { id: 'A' }], fraction: 0.5 }],
        children: [node('box')],
      },
    ],
  ];
  it.each(namedConsumers)('单轴测量和布局试算能读取兄弟生成的名称，%s', (_field, consumer) => {
    const producer = defineComposite({
      namespace: 'test',
      type: 'producer',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('producer') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [{ type: 'coordinate', id: 'A', position: [20, 0] }] }),
    });
    const child: IRChild = { type: 'scope', children: [{ namespace: 'test', type: 'producer' }, consumer] };
    const parent = defineComposite({
      namespace: 'test',
      type: 'probe',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('probe') }),
      prepare: source => source,
      layout: (_, request, ctx) => {
        const slot = ctx.getOrCreateChild('child', () => child);
        const measure = ctx.tryMeasureChild(slot, naturalLayoutProposal, 'x');
        if (measure.kind === 'failed') return ctx.raise(measure.failure);
        const probe = ctx.tryLayoutChild(slot, naturalLayoutProposal);
        if (probe.kind === 'failed') return ctx.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: ctx.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, ctx) => ({ children: [ctx.placeChild(chosen.placements![0].layout)] }),
    });
    const options = { composites: [producer, parent], paths: [derivedPath] };
    const direct = compileTestResult(scene([child]), options);
    const replay = compileTestResult(scene([{ namespace: 'test', type: 'probe' }]), options);
    expect(replay.scene.primitives).toEqual(direct.scene.primitives);
  });

  it('将外部裁剪/元框架与内部数字放置框架分开', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'wrappedNode',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('wrappedNode'),
        child: ChildSchema,
      }),
      prepare: source => source,
      layout: (value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', value.child);

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (value, chosen, context) => {
        const replay = context.placeChild(chosen.placements![0].layout);
        const placement = context.createScope(
          {
            transforms: [
              { kind: 'scale', x: 2, y: 3 },
              { kind: 'translate', x: 10, y: 12 },
            ],
          },
          [replay],
        );
        return {
          children: [
            context.createScope(
              {
                id: 'cell',
                clip: { kind: 'rect', params: { x: 0, y: 0, width: 30, height: 20 } },
                meta: { role: 'cell' },
              },
              [placement],
            ),
          ],
        };
      },
    });

    const result = compileTestResult(
      scene([{ namespace: 'test', type: 'wrappedNode', child: node('content', [2, 3]) }]),
      {
        composites: [definition],
        padding: 0,
      },
    );
    const outer = result.scene.primitives[0];

    expect(outer).toMatchObject({
      type: 'group',
      id: 'cell',
      meta: { role: 'cell' },
      clipRef: result.scene.resources.clips[0].id,
    });
    expect(outer).not.toHaveProperty('transforms');

    if (outer.type !== 'group') throw new Error('expected outer wrapper group');

    expect(outer.children).toHaveLength(1);
    expect(outer.children[0]).toMatchObject({
      type: 'group',
      transforms: [
        { kind: 'scale', x: 2, y: 3 },
        { kind: 'translate', x: 10, y: 12 },
      ],
    });
    expect(result.scene.resources).toEqual({
      paints: [],
      clips: [
        {
          kind: 'clip',
          id: result.scene.resources.clips[0].id,
          path: {
            commands: [
              { kind: 'move', to: [0, 0] },
              { kind: 'line', to: [30, 0] },
              { kind: 'line', to: [30, 20] },
              { kind: 'line', to: [0, 20] },
              { kind: 'close' },
            ],
            fillRule: 'nonzero',
          },
        },
      ],
    });
  });

  it('项目运行时 Scope 在混合的原始/回放引用、产物和边界之间进行转换', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'referencedWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('referencedWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node('target', [1, 0]));
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ transforms: [{ kind: 'translate', x: 10, y: 0 }] }, [
            context.placeChild(chosen.placements![0].layout),
            node('raw', [2, 0]),
          ]),
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: { id: 'raw', anchor: 'center' } },
              { type: 'step', kind: 'line', to: { id: 'target', anchor: 'center' } },
            ],
          },
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'referencedWrapper' }]), {
      composites: [definition],

      padding: 0,
    });
    const targetArtifact = sceneRectangles(result.scene).find(rectangle => rectangle.id === 'target');
    const rawArtifact = sceneRectangles(result.scene).find(rectangle => rectangle.id === 'raw');
    const wrapper = result.scene.primitives.find(primitive => primitive.type === 'group');
    const path = result.scene.primitives.find(primitive => primitive.type === 'path');
    const move = path?.type === 'path' ? path.commands.find(command => command.kind === 'move') : undefined;
    const line = path?.type === 'path' ? path.commands.find(command => command.kind === 'line') : undefined;

    expect(wrapper).toMatchObject({ transforms: [{ kind: 'translate', x: 10, y: 0 }] });
    expect(targetArtifact?.rect.x).toBe(11);
    expect(rawArtifact?.rect.x).toBe(12);
    expect(move).toMatchObject({ to: [12, 0] });
    expect(line).toMatchObject({ to: [11, 0] });
    expect(result.scene.layout).toEqual({ x: 7, y: -4, width: 9, height: 8 });
  });

  it('保留空的 id/meta 范围并将包装器排序为一个 zIndex 兄弟单元', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'emptyAndSorted',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('emptyAndSorted'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_value, _layout, context) => ({
        children: [
          context.createScope({ id: 'empty', meta: { empty: true } }, []),
          node('plain', [20, 0]),
          context.createScope({ id: 'late', zIndex: 5 }, [node('inside', [10, 0])]),
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'emptyAndSorted' }]), {
      composites: [definition],
    });

    expect(result.scene.primitives.at(-1)).toMatchObject({ type: 'group', id: 'late' });
    expect(groups(result.scene.primitives)).toContainEqual(
      expect.objectContaining({ type: 'group', id: 'empty', meta: { empty: true }, children: [] }),
    );
  });

  it('保留编写的 Scope 变换和完整的 Scope 字段', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'allFields',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('allFields') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_value, _layout, context) => ({
        children: [
          context.createScope(
            {
              id: 'all',
              localNamespace: true,
              transforms: [{ kind: 'rotate', degrees: 30, pivot: [4, 5] }],
              position: { kind: 'anchor', target: [20, 30], selfAnchor: [4, 5] },
              clip: { kind: 'rect', params: { x: -20, y: -20, width: 40, height: 40 } },
              zIndex: 2,
              boundingShape: 'circle',
              meta: { role: 'all' },
              animations: [fade],

              defaults: {
                style: { fill: 'red' },
                node: {
                  style: { fill: 'white' },
                },
                reset: ['path'],
              },
            },
            [node('inside')],
          ),
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'allFields' }]), {
      composites: [definition],
    });

    expect(result.scene.primitives[0]).toMatchObject({
      type: 'group',
      id: 'all',
      meta: { role: 'all' },
      animations: [fade],
    });
    expect(result.scene.primitives[0]).toMatchObject({
      transforms: [
        { kind: 'translate', x: expect.any(Number), y: expect.any(Number) },
        { kind: 'rotate', degrees: 30, cx: 4, cy: 5 },
      ],
    });
  });

  it('将编写的 Scope 样式继承应用于 Core 内的回放子项', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'styledReplay',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('styledReplay') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(
          context.withScope({
            defaults: { style: { stroke: 'red' }, node: { shape: 'circle', style: { fill: 'white' } }, reset: true },
          }),
          'child:0',
          node('replayed'),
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
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope(
            {
              defaults: {
                style: { stroke: 'red' },
                node: {
                  shape: 'circle',
                  style: { fill: 'white' },
                },
                reset: true,
              },
            },
            [context.placeChild(chosen.placements![0].layout)],
          ),
        ],
      }),
    });

    const result = compileTestResult(
      scene([
        {
          type: 'scope',
          children: [{ namespace: 'test', type: 'styledReplay' }],
          defaults: { style: { color: 'blue' } },
        },
      ]),
      { composites: [definition], padding: 0 },
    );
    const leaves: Array<ScenePrimitive> = [];

    const visit = (primitive: ScenePrimitive): void => {
      if (primitive.type === 'group') primitive.children.forEach(visit);
      else leaves.push(primitive);
    };

    result.scene.primitives.forEach(visit);

    expect(leaves).toContainEqual(expect.objectContaining({ type: 'ellipse', fill: 'white', stroke: 'red' }));
    expect(leaves.some(primitive => primitive.type === 'rect')).toBe(false);
  });

  it('在回放 Scope 样式下重新物化嵌套的布局感知复合组件', () => {
    const leaf = defineComposite({
      namespace: 'test',
      type: 'styledReplayLeaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('styledReplayLeaf') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [node('nested-replayed')] }),
    });
    const owner = defineComposite({
      namespace: 'test',
      type: 'styledReplayOwner',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('styledReplayOwner') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context.withScope({ defaults: { style: { fill: 'purple' } } }), 'child:0', {
          namespace: 'test',
          type: 'styledReplayLeaf',
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope(
            {
              defaults: { style: { fill: 'purple' } },
            },
            [context.placeChild(chosen.placements![0].layout)],
          ),
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'styledReplayOwner' }]), {
      composites: [leaf, owner],
      padding: 0,
    });
    const rects: Array<ScenePrimitive> = [];

    const visit = (primitive: ScenePrimitive): void => {
      if (primitive.type === 'group') primitive.children.forEach(visit);
      else if (primitive.type === 'rect') rects.push(primitive);
    };

    result.scene.primitives.forEach(visit);

    expect(rects).toContainEqual(expect.objectContaining({ id: 'nested-replayed', fill: 'purple' }));
  });

  it('当通过兄弟包装分支到达时，拒绝相同的回放', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'duplicateWrappedReplay',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('duplicateWrappedReplay'),
      }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node('once'));

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => {
        const replay = context.placeChild(chosen.placements![0].layout);
        return { children: [context.createScope({ id: 'a' }, [replay]), context.createScope({ id: 'b' }, [replay])] };
      },
    });

    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'duplicateWrappedReplay' }]), {
        composites: [definition],
      }),
    ).toThrow(/replay.*once|already.*replay/i);
  });

  it('在有效回放可以发布警告或被使用之前预检整个输出树', () => {
    const warnings: Array<{ code: string }> = [];
    const definition = defineComposite({
      namespace: 'test',
      type: 'wholeTreePreflight',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('wholeTreePreflight') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', {
          type: 'node',
          id: 'same',
          position: [20, 0],
          text: [{ segments: [{ tex: 'x' }] }],
        });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => {
        const replay = context.placeChild(chosen.placements![0].layout);
        return { children: [replay, {} as CompositeCompileChild] };
      },
    });

    expect(() =>
      compileTestResult(scene([node('same'), { namespace: 'test', type: 'wholeTreePreflight' }]), {
        composites: [definition],
        onWarn: warning => warnings.push(warning),
      }),
    ).toThrow(/output child|forged|belong/i);
    expect(warnings).toEqual([]);
  });

  it('在回放副作用变得可观察到之前预检嵌套运行时 Scope 裁剪', () => {
    let clipLowerCalls = 0;
    let replayHandle: CompositeCompileChild | undefined;
    let scopeHandle: CompositeCompileChild | undefined;
    let retainedResult: LayoutChildHandle | undefined;
    const conditionalClip = defineClip({
      kind: 'conditionalPreflightClip',
      schema: strictObject({
        kind: literal('conditionalPreflightClip'),
        params: strictObject({
          fail: boolean(),
        }),
      }),

      lower: spec => {
        clipLowerCalls += 1;
        if (spec.params.fail) throw new Error('runtime Scope clip failed');
        {
          const params = { x: -10, y: -10, width: 20, height: 20 };
          return {
            commands: [
              { kind: 'move', to: [params.x, params.y] },
              { kind: 'line', to: [params.x + params.width, params.y] },
              { kind: 'line', to: [params.x + params.width, params.y + params.height] },
              { kind: 'line', to: [params.x, params.y + params.height] },
              { kind: 'close' },
            ],
            fillRule: 'nonzero',
          };
        }
      },
    });
    let emitted = 0;
    const artifactLeaf = defineComposite({
      namespace: 'test',
      type: 'preflightArtifactLeaf',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('preflightArtifactLeaf'),
      }),
      artifactSchema: strictObject({ candidate: literal(true) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => {
        emitted++;
        return {
          children: [
            {
              type: 'scope',
              children: [
                {
                  type: 'node',
                  id: 'same',
                  position: [20, 0],
                  style: {
                    fill: {
                      kind: 'linearGradient',
                      stops: [
                        { offset: 0, color: '#000' },
                        { offset: 1, color: '#fff' },
                      ],
                    },
                  },
                },
                node('same', [40, 0]),
                { type: 'path', children: [] },
              ],
            },
          ],
          artifact: { candidate: true as const },
        };
      },
    });
    const definition = defineComposite({
      namespace: 'test',
      type: 'nestedScopeClipPreflight',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('nestedScopeClipPreflight'),
        fail: boolean(),
      }),
      prepare: source => source,
      layout: (value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'preflightArtifactLeaf' });
        retainedResult = laid;

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (value, chosen, context) => {
        replayHandle = context.placeChild(chosen.placements![0].layout);
        scopeHandle = context.createScope(
          { clip: { kind: 'conditionalPreflightClip', params: { fail: value.fail } } },
          [context.createScope({}, [])],
        );
        return { children: [replayHandle, scopeHandle] };
      },
    });
    const warnings: Array<{ code: string }> = [];
    const options = {
      composites: [artifactLeaf, definition],
      clips: [conditionalClip],

      onWarn: (warning: { code: string }): void => {
        warnings.push(warning);
      },
    };

    const failingIr = scene([{ namespace: 'test', type: 'nestedScopeClipPreflight', fail: true }]);
    const context = createCompileRuntime(failingIr, options, {
      shouldCaptureProvenance: true,
      shouldCaptureArtifacts: true,
    });
    const {
      state: { composite, execution, workspace },
    } = context;
    const { namespaceStack, provenanceTracker } = execution;
    expect(() => compileScene(failingIr, context)).toThrow(/runtime Scope clip failed/i);
    expect(provenanceTracker).toBeDefined();
    expect(warnings).toEqual([]);
    expect(clipLowerCalls).toBe(1);
    expect(workspace.diagnosticCollector.warnings).toEqual([]);
    expect(workspace.paintRegistry.getResources()).toEqual([]);
    expect(workspace.clipRegistry.getResources()).toEqual([]);
    expect(namespaceStack.lookupReference('same')?.geometry).toBeUndefined();
    expect([...provenanceTracker!.capture([]).ownerMap.values()].filter(owner => owner.id !== undefined)).toEqual([]);
    expect(composite.outputChildren.get(replayHandle!)).toMatchObject({ used: false });
    expect(composite.outputChildren.get(scopeHandle!)).toMatchObject({ used: false });

    expect(retainedResult).toBeDefined();
    const held = composite.outputChildren.get(replayHandle!)!.child;
    if (held.kind !== 'replay') throw Error('Expected selected output');
    const transaction = composite.replayTransactions.get(held.replay);

    expect(transaction).toMatchObject({ used: false });
    expect(emitted).toBe(0);
    const committed = compileTestResult(
      scene([{ namespace: 'test', type: 'nestedScopeClipPreflight', fail: false }]),
      options,
    );

    expect(emitted).toBe(1);
    expect(committed.scene.primitives).toHaveLength(2);
    expect(
      [...committed.scene.resources.paints, ...committed.scene.resources.clips].map(resource => resource.kind),
    ).toEqual(['paint', 'clip']);
    expect(warnings.map(warning => warning.code)).toContain(BuiltinCompileWarningCode.DuplicateNodeId);
    expect(clipLowerCalls).toBe(2);
  });

  it('在全树预检期间拒绝重复的运行时 Scope 句柄', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'repeatedScopeHandle',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('repeatedScopeHandle') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_value, _layout, context) => {
        const scope = context.createScope({ id: 'only-once' }, [node('inside')]);
        return { children: [scope, scope] };
      },
    });

    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'repeatedScopeHandle' }]), { composites: [definition] }),
    ).toThrow(/same output child|more than once|consum/i);
  });

  it('拒绝跨编译会话保留的句柄和布局结果', () => {
    let retainedHandle: CompositeCompileChild | undefined;
    let retainedResult: LayoutChildHandle | undefined;
    let run = 0;
    const definition = defineComposite({
      namespace: 'test',
      type: 'retained',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('retained') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        run += 1;
        if (run === 1) {
          retainedResult = resolvedResultOf(context, 'child:0', node('retained'));
        }

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(retainedResult!),
            placements: [{ layout: retainedResult! }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => {
        retainedHandle ??= context.placeChild(chosen.placements![0].layout);
        return { children: [retainedHandle] };
      },
    });

    compileTestResult(scene([{ namespace: 'test', type: 'retained' }]), { composites: [definition] });

    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'retained' }]), { composites: [definition] }),
    ).toThrow(/compile|session|forged|belong/i);
  });

  it('拒绝同一编译中另一个回调的输出句柄', () => {
    let foreignHandle: CompositeCompileChild | undefined;
    let foreignResult: LayoutChildHandle | undefined;
    const producer = defineComposite({
      namespace: 'test',
      type: 'producer',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('producer') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        foreignResult = resolvedResultOf(context, 'child:0', node('foreign'));

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(foreignResult),
            placements: [{ layout: foreignResult }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => {
        foreignHandle = context.placeChild(chosen.placements![0].layout);
        return { children: [foreignHandle] };
      },
    });
    let consumerComposeCalls = 0;
    const consumer = defineComposite({
      namespace: 'test',
      type: 'consumer',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('consumer') }),
      prepare: source => source,
      layout: (_value, _request, context) => {
        const localResult = resolvedResultOf(context, 'child:0', node('local'));
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(localResult),
            placements: [{ layout: localResult }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, _chosen, context) => {
        consumerComposeCalls += 1;
        return {
          children: [context.createScope({}, [foreignHandle!])],
        };
      },
    });

    expect(() =>
      compileTestResult(
        scene([
          { namespace: 'test', type: 'producer' },
          { namespace: 'test', type: 'consumer' },
        ]),
        { composites: [producer, consumer] },
      ),
    ).toThrow(/output child that does not belong to this composite callback/i);
    expect(foreignHandle).toBeDefined();
    expect(consumerComposeCalls).toBe(1);
  });

  it('拒绝同一编译中另一个回调的布局结果', () => {
    let foreignResult: LayoutChildHandle | undefined;
    const producer = defineComposite({
      namespace: 'test',
      type: 'resultProducer',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('resultProducer') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        foreignResult = resolvedResultOf(context, 'child:0', node('foreign-result'));
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_value, _chosen, _context) => ({ children: [] }),
    });
    const consumer = defineComposite({
      namespace: 'test',
      type: 'resultConsumer',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('resultConsumer') }),
      prepare: source => source,
      layout: (_value, request, context) => ({
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds(foreignResult!),
          placements: [{ layout: foreignResult! }],
          outputInput: undefined,
        },
      }),
      compose: (_value, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    expect(() =>
      compileTestResult(
        scene([
          { namespace: 'test', type: 'resultProducer' },
          { namespace: 'test', type: 'resultConsumer' },
        ]),
        { composites: [producer, consumer] },
      ),
    ).toThrow(/another callback|callback owner/i);
  });

  it('拒绝伪造的输出子项和伪造的布局结果', () => {
    const forgedChild = defineComposite({
      namespace: 'test',
      type: 'forgedChild',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('forgedChild') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_value, _layout, context) => ({
        children: [context.createScope({}, [{} as CompositeCompileChild])],
      }),
    });
    const forgedResult = defineComposite({
      namespace: 'test',
      type: 'forgedResult',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('forgedResult') }),
      prepare: source => source,
      layout: (_value, request, context) => ({
        kind: 'layout',
        layout: {
          allocationBounds: context.getAllocationBounds({} as LayoutChildHandle),
          placements: [{ layout: {} as LayoutChildHandle }],
          outputInput: undefined,
        },
      }),
      compose: (_value, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'forgedChild' }]), { composites: [forgedChild] }),
    ).toThrow(/forged|output child|belong/i);
    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'forgedResult' }]), { composites: [forgedResult] }),
    ).toThrow(/layout|replay|forged|belong/i);
  });

  it('仅导入一次嵌套回放的绘制及裁剪资源，图元引用保持有效', () => {
    const paint: IRPaint = {
      kind: 'linearGradient',
      stops: [
        { offset: 0, color: '#f00' },
        { offset: 1, color: '#00f' },
      ],
    };
    const definition = defineComposite({
      namespace: 'test',
      type: 'resourceWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('resourceWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', {
          type: 'scope',
          clip: { kind: 'rect', params: { x: -20, y: -20, width: 40, height: 40 } },
          children: [{ ...node('resource'), style: { fill: paint } }],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ clip: { kind: 'rect', params: { x: -10, y: -10, width: 20, height: 20 } } }, [
            context.createScope({}, [context.placeChild(chosen.placements![0].layout)]),
          ]),
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'resourceWrapper' }]), {
      composites: [definition],
    });
    const resources = result.scene.resources;
    const ids = [...resources.paints.map(resource => resource.id), ...resources.clips.map(resource => resource.id)];

    expect(new Set(ids).size).toBe(ids.length);
    expect(resources.paints).toHaveLength(1);
    expect(resources.clips).toHaveLength(2);
    expect(groups(result.scene.primitives).filter(group => group.clipRef !== undefined)).toHaveLength(2);

    const serializedPrimitives = JSON.stringify(result.scene.primitives);

    for (const id of ids) expect(serializedPrimitives).toContain(id);
  });

  it('通过嵌套运行时范围从探测源重新调整回放产物', () => {
    const leaf = defineComposite({
      namespace: 'test',
      type: 'artifactLeaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('artifactLeaf') }),
      artifactSchema: strictObject({ leaf: literal(true) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [node('artifact-node')], artifact: { leaf: true } }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'artifactParent',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('artifactParent') }),
      artifactSchema: strictObject({ parent: literal(true) }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', {
          type: 'scope',
          children: [{ namespace: 'test', type: 'artifactLeaf' }],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: { parent: true },
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ id: 'outer' }, [
            context.createScope({}, [context.placeChild(chosen.placements![0].layout)]),
          ]),
        ],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'artifactParent' }]), {
      composites: [leaf, parent],
    });
    const leafArtifact = result.artifacts.find(artifact => artifact.type === 'artifactLeaf');

    expect(leafArtifact?.occurrence.expansionPath).toEqual([
      { kind: 'output', index: 0 },
      { kind: 'scopeChild', index: 0 },
      { kind: 'replay', index: 0 },
      { kind: 'scopeChild', index: 0 },
    ]);
    expect(formatCompileOccurrence(leafArtifact!.occurrence)).toBe(
      'children[0]::output[0]::scopeChild[0]::replay[0]::scopeChild[0]',
    );
  });

  it('将回放的 id 保留在运行时本地命名空间内', () => {
    const warnings: Array<{ code: string }> = [];
    const definition = defineComposite({
      namespace: 'test',
      type: 'localWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('localWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node('secret'));
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ id: 'local', localNamespace: true }, [
            context.placeChild(chosen.placements![0].layout),
          ]),
          {
            type: 'path',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: { id: 'secret' } },
            ],
          },
        ],
      }),
    });

    compileTestResult(scene([{ namespace: 'test', type: 'localWrapper' }]), {
      composites: [definition],
      onWarn: warning => warnings.push(warning),
    });

    expect(warnings).toContainEqual(
      expect.objectContaining({ code: BuiltinCompileWarningCode.UnresolvedNodeReference }),
    );
  });

  it('允许回放的 id 隐藏运行时本地命名空间内的外部 id', () => {
    const warnings: Array<{ code: string }> = [];
    const definition = defineComposite({
      namespace: 'test',
      type: 'localShadowWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('localShadowWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node('shared', [10, 0]));
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ id: 'local', localNamespace: true }, [
            context.placeChild(chosen.placements![0].layout),
          ]),
        ],
      }),
    });

    const result = compileTestResult(scene([node('shared'), { namespace: 'test', type: 'localShadowWrapper' }]), {
      composites: [definition],
      onWarn: warning => warnings.push(warning),
    });

    expect(groups(result.scene.primitives)).toContainEqual(expect.objectContaining({ id: 'local' }));
    expect(warnings).not.toContainEqual(expect.objectContaining({ code: BuiltinCompileWarningCode.DuplicateNodeId }));
  });

  it('选中 replay 的全部重名声明与前后声明合并，未选 probe 不计入', () => {
    const warnings: Array<{ code: string; message: string; path: unknown }> = [];
    const definition = defineComposite({
      namespace: 'test',
      type: 'duplicateGroup',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('duplicateGroup') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        resolvedResultOf(context, 'child:0', { type: 'scope', children: [node('discarded'), node('discarded')] });
        const laid = resolvedResultOf(context, 'child:1', {
          type: 'scope',
          children: [node('shared', [10, 0]), node('shared', [20, 0]), node('shared', [30, 0])],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    compileTestResult(scene([node('shared'), { namespace: 'test', type: 'duplicateGroup' }, node('shared', [40, 0])]), {
      composites: [definition],
      onWarn: warning => warnings.push(warning),
    });
    const duplicates = warnings.filter(warning => warning.code === BuiltinCompileWarningCode.DuplicateNodeId);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].path).toEqual(['children', 2, 'id']);
    expect(duplicates[0].message).not.toContain('discarded');
    expect(duplicates[0].message.match(/\.id/g)).toHaveLength(5);
  });

  it('在抑制过时的父碰撞时保留探测本地重复警告', () => {
    const warnings: Array<{ code: string; message: string }> = [];
    const definition = defineComposite({
      namespace: 'test',
      type: 'orderedDuplicateWrapper',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('orderedDuplicateWrapper') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', {
          type: 'scope',
          children: [
            {
              type: 'scope',
              localNamespace: true,
              children: [node('shared'), node('shared', [2, 0])],
            },
            node('shared', [10, 0]),
          ],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [context.createScope({ localNamespace: true }, [context.placeChild(chosen.placements![0].layout)])],
      }),
    });

    compileTestResult(scene([node('shared'), { namespace: 'test', type: 'orderedDuplicateWrapper' }]), {
      composites: [definition],
      onWarn: warning => warnings.push(warning),
    });

    const duplicates = warnings.filter(warning => warning.code === BuiltinCompileWarningCode.DuplicateNodeId);

    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].message).toContain('under <Scope localNamespace>');
  });

  it('Scope 句柄借用调用方的属性与子项列表', () => {
    const session = new CompositeCompileState();
    const props = { id: 'borrowed', meta: { role: 'content' } };
    const children = [node('content')];
    const handle = createCompositeScopeChild(session, { label: 'test.scope' }, props, children);
    const output = session.outputChildren.get(handle)?.child;
    expect(output?.kind).toBe('scope');
    if (output?.kind !== 'scope') throw new Error('expected a Scope output');
    expect(output.props).toBe(props);
    expect(output.children).toBe(children);
    expect(Object.isFrozen(props.meta)).toBe(false);
    expect(Object.isFrozen(children)).toBe(false);
  });

  it('保留类型化 Scope 与回放配置中可选字段的省略语义', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'optionalWrapperFields',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('optionalWrapperFields') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(
          context.withScope({ defaults: { style: { fill: undefined } } }),
          'child:0',
          node('optional-fields'),
        );
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [
              { layout: laid, environment: { transforms: [{ kind: 'scale', x: 1, y: undefined }] }, clip: undefined },
            ],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [
          context.createScope({ id: undefined, defaults: { style: { fill: undefined } } }, [
            context.placeChild(chosen.placements![0].layout),
          ]),
        ],
      }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'optionalWrapperFields' }]), {
      composites: [definition],
    });
    expect(JSON.stringify(result.scene.primitives).match(/optional-fields/g)).toHaveLength(1);
  });

  it('在父分配坐标裁剪之前应用回放放置，而不改变结果边界', () => {
    const BoundsSchema = strictObject({ x: number(), y: number(), width: number(), height: number() });
    const definition = defineComposite({
      namespace: 'test',
      type: 'replayCoordinateOrder',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('replayCoordinateOrder') }),
      artifactSchema: strictObject({ before: BoundsSchema, after: BoundsSchema }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', node('coordinate-order'));
        const before = fixtureVisual(context, laid);

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [
              {
                layout: laid,
                environment: { transforms: [{ kind: 'translate', x: 20, y: 0 }] },
                clip: { kind: 'rect', params: { x: 18, y: -10, width: 4, height: 20 } },
              },
            ],
            outputInput: { before, after: fixtureVisual(context, laid) },
          },
        };
      },
      compose: (_value, chosen, context) => {
        const replay = context.placeChild(chosen.placements![0].layout);
        return { children: [replay], artifact: chosen.outputInput };
      },
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'replayCoordinateOrder' }]), {
      composites: [definition],
      padding: 0,
    });
    const outer = result.scene.primitives[0];

    expect(outer).toMatchObject({
      type: 'group',
      clipRef: result.scene.resources.clips[0].id,
    });
    expect(outer).not.toHaveProperty('transforms');

    if (outer.type !== 'group') throw new Error('expected replay clip group');

    expect(outer.children[0]).toMatchObject({
      type: 'group',
      transforms: [{ kind: 'translate', x: 20, y: 0 }],
    });

    const artifact = result.artifacts[0];

    expect(artifact.value.before).toEqual(artifact.value.after);
    expect(result.scene.layout).toEqual({ x: 18, y: -4.5, width: 4, height: 9 });
  });

  it('拒绝直接放置在运行时 Scope 输出中的丢弃布局结果', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'discardedResultScope',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('discardedResultScope') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const discarded = resolvedResultOf(context, 'child:0', node('discarded-result'));
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: discarded },
        };
      },
      compose: (_value, chosen, context) => ({
        children: [context.createScope({}, [chosen.outputInput as unknown as CompositeCompileChild])],
      }),
    });

    expect(() =>
      compileTestResult(scene([{ namespace: 'test', type: 'discardedResultScope' }]), { composites: [definition] }),
    ).toThrow(/invalid|forged|output child/i);
  });

  it('在一次编译中表达类似 Table 的根、Cell 放置、内容回放和边框回放', () => {
    const borderLeaf = defineComposite({
      namespace: 'test',
      type: 'borderLeaf',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('borderLeaf') }),
      artifactSchema: strictObject({ role: literal('border') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [
          {
            type: 'path',
            id: 'border',
            children: [
              { type: 'step', kind: 'move', to: [0, 0] },
              { type: 'step', kind: 'line', to: [40, 0] },
            ],
          },
        ],
        artifact: { role: 'border' },
      }),
    });
    const definition = defineComposite({
      namespace: 'test',
      type: 'tableLike',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('tableLike') }),
      prepare: source => source,
      layout: (_value, request, context) => {
        const content = resolvedResultOf(context, 'child:0', node('content'), {
          x: { kind: LayoutAxisProposalKind.Range, min: 0, max: 40 },
          y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
        });
        const border = resolvedResultOf(context, 'child:1', { namespace: 'test', type: 'borderLeaf' });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(content),
            placements: [{ layout: content }, { layout: border }],
            outputInput: undefined,
          },
        };
      },
      compose: (_value, chosen, context) => {
        const cell = context.createScope(
          {
            id: 'cell-0-0',
            clip: { kind: 'rect', params: { x: 0, y: 0, width: 40, height: 20 } },
            meta: { row: 0, column: 0 },
          },
          [
            context.createScope({ transforms: [{ kind: 'translate', x: 5, y: 6 }] }, [
              context.placeChild(chosen.placements![0].layout),
            ]),
          ],
        );
        return {
          children: [
            context.createScope({ id: 'table-root', localNamespace: true }, [
              node('allocation-sentinel'),
              cell,
              context.placeChild(chosen.placements![1].layout),
            ]),
          ],
        };
      },
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'tableLike' }]), {
      composites: [borderLeaf, definition],
    });
    const root = result.scene.primitives[0];

    expect(root).toMatchObject({ type: 'group', id: 'table-root' });

    if (root.type !== 'group') throw new Error('expected table root group');

    expect(root.children).toHaveLength(3);
    expect(groups(root.children)).toContainEqual(
      expect.objectContaining({
        type: 'group',
        id: 'cell-0-0',
        meta: { row: 0, column: 0 },
        clipRef: result.scene.resources.clips[0].id,
      }),
    );
    expect(JSON.stringify(root.children).match(/content/g)).toHaveLength(1);
    expect(JSON.stringify(root.children).match(/border/g)).toHaveLength(1);

    const borderArtifact = result.artifacts[0];

    expect(formatCompileOccurrence(borderArtifact.occurrence)).toBe('children[0]::output[0]::replay[2]');
  });
});
