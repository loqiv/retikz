import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import type {
  CompositeLayoutContext,
  IRChild,
  IRPaint,
  IRScene,
  LayoutChildHandle,
  LayoutProposal,
} from '../../../../core/src';
import {
  BuiltinCompileWarningCode,
  CompositeBaseSchema,
  defineComposite,
  LayoutAxisProposalKind,
  LayoutChildProbeKind,
  LayoutIntrinsicMode,
  naturalLayoutProposal,
} from '../../../../core/src';
import { formatCompileOccurrence } from '../../../src/execute';
import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';
import { tryFixtureVisual, emptyFixtureLayout } from '../../helpers/layout-fixture';

const scene = (children: IRScene['children']): IRScene => ({
  version: 1,
  type: 'scene',
  children,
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

const gradient = (first: `#${string}`, second: `#${string}`): IRPaint => ({
  kind: 'linearGradient',
  stops: [
    { offset: 0, color: first },
    { offset: 1, color: second },
  ],
});

describe('布局感知的复合事务和产物', () => {
  it('仅针对最小的、自然的和精确的事务副作用提交精确的探测', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'multiProposalIsolation',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('multiProposalIsolation'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'node',
            id: 'minimum-only',
            position: [0, 0],
            text: 'minimum',
            style: { fill: gradient('#100', '#200') },
          })),
          {
            x: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Minimum },
            y: { kind: LayoutAxisProposalKind.Intrinsic, mode: LayoutIntrinsicMode.Natural },
          },
        );
        context.tryLayoutChild(
          context.getOrCreateChild('child:1', () => ({
            type: 'node',
            id: 'natural-only',
            position: [0, 0],
            text: 'natural',
            style: { fill: gradient('#300', '#400') },
          })),
          naturalLayoutProposal,
        );
        const exact = resolvedResultOf(
          context,
          'child:2',
          {
            type: 'node',
            id: 'exact-only',
            position: [0, 0],
            text: 'exact',
            style: { fill: gradient('#500', '#600') },
          },
          {
            x: { kind: LayoutAxisProposalKind.Exact, value: 80 },
            y: { kind: LayoutAxisProposalKind.Exact, value: 30 },
          },
        );

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(exact),
            placements: [{ layout: exact }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'multiProposalIsolation' }]), {
      composites: [definition],
    });
    const serialized = JSON.stringify(result);

    expect(serialized).toContain('exact-only');
    expect(serialized).not.toContain('minimum-only');
    expect(serialized).not.toContain('natural-only');
    expect(result.scene.resources).toEqual({
      paints: [
        {
          kind: 'paint',
          id: result.scene.resources.paints[0].id,
          spec: gradient('#500', '#600'),
        },
      ],
      clips: [],
    });
    expect(result.artifacts).toEqual([]);
  });

  it('仅发布回放的资源并保留最终的资源排序', () => {
    const discarded = gradient('#f00', '#0f0');
    const selected = gradient('#00f', '#fff');
    const definition = defineComposite({
      namespace: 'test',
      type: 'resourceProbe',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('resourceProbe'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'node',
            position: [0, 0],
            text: 'discarded',
            style: { fill: discarded },
          })),
          naturalLayoutProposal,
        );
        const final = resolvedResultOf(context, 'child:1', {
          type: 'node',
          position: [0, 0],
          text: 'selected',
          style: { fill: selected },
        });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(final),
            placements: [{ layout: final }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });

    const result = compileTestResult(scene([{ namespace: 'test', type: 'resourceProbe' }]), {
      composites: [definition],
    });

    expect(result.scene.resources).toEqual({
      paints: [
        {
          kind: 'paint',
          id: result.scene.resources.paints[0].id,
          spec: selected,
        },
      ],
      clips: [],
    });
  });

  it('丢弃探测警告，直到选择相应的回放', () => {
    const makeWarningProbe = (selectChild: boolean) =>
      defineComposite({
        namespace: 'test',
        type: 'warningProbe',
        schema: CompositeBaseSchema.extend({
          namespace: literal('test'),
          type: literal('warningProbe'),
        }),
        prepare: source => source,
        layout: (_, _request, context) => {
          const probed = context.tryLayoutChild(
            context.getOrCreateChild('child:0', () => ({
              type: 'node',
              position: [0, 0],
              text: [{ segments: [{ tex: 'x' }] }],
            })),
            naturalLayoutProposal,
          );
          if (probed.kind !== 'resolved') throw new Error('expected resolved tex node probe');
          const visual = context.tryMeasureVisualBounds(probed.result);
          if (visual.kind === 'failed') return context.raise(visual.failure);
          return {
            kind: 'layout',
            layout: {
              allocationBounds: { x: 0, y: 0, width: 0, height: 0 },
              placements: selectChild ? [{ layout: probed.result }] : undefined,
              outputInput: undefined,
            },
          };
        },
        compose: (_source, chosen, context) => ({
          children: chosen.placements?.length ? [context.placeChild(chosen.placements[0].layout)] : [],
        }),
      });

    const discardedWarnings: Array<{ code: string; message?: string; path?: unknown }> = [];
    compileTestResult(scene([{ namespace: 'test', type: 'warningProbe' }]), {
      composites: [makeWarningProbe(false)],
      onWarn: warning => discardedWarnings.push(warning),
    });
    expect(discardedWarnings).not.toContainEqual(
      expect.objectContaining({ code: BuiltinCompileWarningCode.TexLowererMissing }),
    );

    // 确认丢弃分支确实通过视觉试算进入公式降级流程（lowerTex 被真实调用且告警被丢弃）
    const lowerTexCalls: Array<string> = [];
    const discardedInvalidWarnings: Array<{ code: string }> = [];
    compileTestResult(scene([{ namespace: 'test', type: 'warningProbe' }]), {
      composites: [makeWarningProbe(false)],
      lowerTex: request => {
        lowerTexCalls.push(request.tex);
        return null;
      },
      onWarn: warning => discardedInvalidWarnings.push(warning),
    });
    expect(lowerTexCalls.length).toBeGreaterThanOrEqual(1);
    expect(lowerTexCalls.every(tex => tex === 'x')).toBe(true);
    expect(discardedInvalidWarnings).not.toContainEqual(
      expect.objectContaining({ code: BuiltinCompileWarningCode.TexInvalid }),
    );

    // 阳性对照：真正选中并放置该子项时，TexLowererMissing 警告应被保留并送达
    const selectedWarnings: Array<{ code: string; message?: string; path?: unknown }> = [];
    compileTestResult(scene([{ namespace: 'test', type: 'warningProbe' }]), {
      composites: [makeWarningProbe(true)],
      onWarn: warning => selectedWarnings.push(warning),
    });
    expect(selectedWarnings).toContainEqual(
      expect.objectContaining({ code: BuiltinCompileWarningCode.TexLowererMissing }),
    );
  });

  it('丢弃在失败的子项之前创建的资源、警告、身份和产物', () => {
    const failure = defineComposite({
      namespace: 'test',
      type: 'lateProbeFailure',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('lateProbeFailure') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => {
        throw new Error('late failure');
      },
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'failedSideEffectIsolation',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('failedSideEffectIsolation'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const probe = tryFixtureVisual(
          context,
          context.getOrCreateChild('child:0', () => ({
            type: 'scope',
            children: [
              {
                type: 'node',
                id: 'discarded-side-effects',
                position: [0, 0],
                text: [{ segments: [{ tex: 'x' }] }],
                style: { fill: gradient('#123', '#456') },
              },
              { namespace: 'test', type: 'lateProbeFailure' },
            ],
          })),
          naturalLayoutProposal,
        );

        expect(probe.kind).toBe(LayoutChildProbeKind.Failed);

        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_source, _chosen, _context) => ({ children: [] }),
    });
    const warnings: Array<{ code: string }> = [];

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'failedSideEffectIsolation' }]), {
      composites: [failure, parent],

      onWarn: warning => warnings.push(warning),
    });

    expect(result.scene.primitives).toEqual([]);
    expect(result.scene.resources).toEqual({ paints: [], clips: [] });
    expect(result.artifacts).toEqual([]);
    expect(warnings).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('discarded-side-effects');
  });

  it('在后续同级节点解析前提交回放的命名空间条目', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'namedChild',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('namedChild'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', {
          type: 'node',
          id: 'inside',
          position: [20, 10],
          layout: { minimumSize: 10 },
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
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const result = compileTestResult(
      scene([
        { namespace: 'test', type: 'namedChild' },
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: { id: 'inside' } },
          ],
        },
      ]),
      { composites: [definition] },
    );

    expect(result.scene.primitives.some(primitive => primitive.type === 'path')).toBe(true);
  });

  it('使废弃的探测命名空间对后来的同级不可见', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'discardedNamespace',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('discardedNamespace'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({ type: 'node', id: 'discarded', position: [20, 0] })),
          naturalLayoutProposal,
        );
        return {
          kind: 'layout',
          layout: { allocationBounds: { x: 0, y: 0, width: 0, height: 0 }, outputInput: undefined },
        };
      },
      compose: (_source, _chosen, _context) => ({ children: [] }),
    });
    const warnings: Array<{ code: string }> = [];
    const result = compileTestResult(
      scene([
        { namespace: 'test', type: 'discardedNamespace' },
        {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: { id: 'discarded' } },
          ],
        },
      ]),
      {
        composites: [definition],
        onWarn: warning => warnings.push(warning),
      },
    );

    expect(warnings).toContainEqual(
      expect.objectContaining({ code: BuiltinCompileWarningCode.UnresolvedNodeReference }),
    );
    expect(result.scene.primitives.some(primitive => primitive.type === 'path')).toBe(false);
  });

  it('让 layoutChild 解析在复合发生之前完成的引用', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'currentReferences',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('currentReferences'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        const child = resolvedResultOf(context, 'child:0', {
          type: 'path',
          children: [
            { type: 'step', kind: 'move', to: [0, 0] },
            { type: 'step', kind: 'line', to: { id: 'ready' } },
          ],
        });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(child),
            placements: [{ layout: child }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const warnings: Array<{ code: string }> = [];
    const result = compileTestResult(
      scene([
        { type: 'node', id: 'ready', position: [20, 0] },
        { namespace: 'test', type: 'currentReferences' },
      ]),
      {
        composites: [definition],
        onWarn: warning => warnings.push(warning),
      },
    );

    expect(warnings).toEqual([]);
    expect(result.scene.primitives.some(primitive => primitive.type === 'path')).toBe(true);
  });

  it('在回放后代前输出父级产物并组合实例定位器', () => {
    const child = defineComposite({
      namespace: 'test',
      type: 'child',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('child'),
      }),
      artifactSchema: strictObject({ role: literal('child') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [{ type: 'node', position: [0, 0], text: 'child' }],
        artifact: { role: 'child' },
      }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'parent',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('parent'),
      }),
      artifactSchema: strictObject({ role: literal('parent') }),
      prepare: source => source,
      layout: (_, request, context) => {
        const laid = resolvedResultOf(context, 'child:0', { namespace: 'test', type: 'child' });
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(laid),
            placements: [{ layout: laid }],
            outputInput: { role: 'parent' },
          },
        };
      },
      compose: (_, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'parent' }]), {
      composites: [child, parent],
    });

    expect(result.artifacts).toMatchObject([
      {
        type: 'parent',
        occurrence: { sourcePath: ['children', 0], expansionPath: [] },
      },
      {
        type: 'child',
        occurrence: {
          sourcePath: ['children', 0],
          expansionPath: [{ kind: 'replay', index: 0 }],
        },
      },
    ]);
  });

  it('通过生成的输出事件跟踪嵌套产物', () => {
    const layout = defineComposite({
      namespace: 'test',
      type: 'layoutArtifact',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('layoutArtifact'),
      }),
      artifactSchema: strictObject({ ok: literal(true) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: { ok: true } }),
    });
    const wrapper = defineComposite({
      namespace: 'test',
      type: 'wrapper',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('wrapper'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [{ namespace: 'test', type: 'layoutArtifact' }] }),
    });

    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'wrapper' }]), {
      composites: [wrapper, layout],
    });

    expect(result.artifacts[0]?.occurrence).toEqual({
      sourcePath: ['children', 0],
      expansionPath: [{ kind: 'output', index: 0 }],
    });
  });

  it('区分生成的输出 Scope 后代和规范 Scope 后代', () => {
    const leaf = defineComposite({
      namespace: 'test',
      type: 'leafArtifact',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('leafArtifact'),
      }),
      artifactSchema: strictObject({ leaf: literal(true) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: { leaf: true } }),
    });
    const wrapper = defineComposite({
      namespace: 'test',
      type: 'scopeOutput',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('scopeOutput'),
      }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [
          {
            type: 'scope',
            children: [{ namespace: 'test', type: 'leafArtifact' }],
          },
        ],
      }),
    });
    const result = compileTestResultWithArtifacts(
      scene([
        { namespace: 'test', type: 'scopeOutput' },
        {
          type: 'scope',
          children: [{ namespace: 'test', type: 'leafArtifact' }],
        },
      ]),
      { composites: [leaf, wrapper] },
    );

    expect(result.artifacts.map(artifact => artifact.occurrence)).toEqual([
      {
        sourcePath: ['children', 0],
        expansionPath: [
          { kind: 'output', index: 0 },
          { kind: 'scopeChild', index: 0 },
        ],
      },
      {
        sourcePath: ['children', 1, 'children', 0],
        expansionPath: [],
      },
    ]);
  });

  it('使用嵌套的 Scope 来源组成回放并忽略丢弃的探测', () => {
    const leaf = defineComposite({
      namespace: 'test',
      type: 'replayedLeaf',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedLeaf'),
      }),
      artifactSchema: strictObject({ leaf: literal(true) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: { leaf: true } }),
    });
    const parent = defineComposite({
      namespace: 'test',
      type: 'replayedScope',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('replayedScope'),
      }),
      prepare: source => source,
      layout: (_, request, context) => {
        context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'scope',
            children: [{ namespace: 'test', type: 'replayedLeaf' }],
          })),
          naturalLayoutProposal,
        );
        const selected = resolvedResultOf(context, 'child:1', {
          type: 'scope',
          children: [{ namespace: 'test', type: 'replayedLeaf' }],
        });

        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(selected),
            placements: [{ layout: selected }],
            outputInput: undefined,
          },
        };
      },
      compose: (_, chosen, context) => ({ children: [context.placeChild(chosen.placements![0].layout)] }),
    });
    const result = compileTestResultWithArtifacts(scene([{ namespace: 'test', type: 'replayedScope' }]), {
      composites: [leaf, parent],
    });

    expect(result.artifacts).toHaveLength(1);
    expect(result.artifacts[0]?.occurrence).toEqual({
      sourcePath: ['children', 0],
      expansionPath: [
        { kind: 'replay', index: 0 },
        { kind: 'scopeChild', index: 0 },
      ],
    });
    expect(formatCompileOccurrence(result.artifacts[0].occurrence)).toBe('children[0]::replay[0]::scopeChild[0]');
  });

  it('返回已分离且不可变的领域产物', () => {
    const payload = { width: 10 };
    const definition = defineComposite({
      namespace: 'test',
      type: 'frozen',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('frozen'),
      }),
      artifactSchema: strictObject({ width: number() }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: payload }),
    });
    const ir = scene([
      { namespace: 'test', type: 'frozen' },
      { type: 'node', id: 'node', position: [0, 0], text: 'N' },
    ]);

    const withoutLayouts = compileTestResultWithArtifacts(ir, { composites: [definition] });
    payload.width = 99;

    expect(withoutLayouts.artifacts).toHaveLength(1);
    expect(withoutLayouts.artifacts[0]?.value).toEqual({ width: 10 });
    expect(Object.isFrozen(withoutLayouts.artifacts)).toBe(true);
    expect(Object.isFrozen(withoutLayouts.artifacts[0]?.value)).toBe(true);
  });
});
