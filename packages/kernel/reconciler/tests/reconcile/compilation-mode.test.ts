import type { IRScene } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, naturalLayoutProposal, LayoutChildProbeKind } from '@retikz/core';
import { RetikzError } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { ReconcilerMode, SceneReconciler } from '../../src';
import { compileTestResult, compileTestSnapshot } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

const input: IRScene = {
  version: 1,
  type: 'scene',
  children: [
    { type: 'coordinate', id: 'origin', position: [10, 20] },
    { type: 'node', id: 'label', position: { direction: 'right', of: 'origin', distance: 12 }, text: 'label' },
  ],
};

describe('统一编译模式', () => {
  it('头插复用普通节点的编译结果，仍为别名和绘制来源登记新地址', () => {
    const source: IRScene = {
      type: 'scene',
      version: 1,
      children: [{ type: 'node', id: 'old', aliasIds: ['alias'], position: [12, 24] }],
    };
    const inserted = { type: 'node' as const, id: 'first' };
    const execution = { shouldCaptureProvenance: true };
    let computed = 0;
    const session = new SceneReconciler(
      {},
      {
        ...execution,
        mode: ReconcilerMode.Incremental,
        trace: record => {
          if (record.phase === 'update' && record.unit === 'element-compile') computed += record.visited;
        },
      },
    );
    try {
      const first = session.mount(source);
      const scopeId = session.getScopeId();
      const after = session.update({
        patched: [{ kind: 'insert', parentId: scopeId, index: 0, elements: [inserted] }],
      });
      expect(computed).toBe(1);
      expect(after.compilation).toEqual(
        compileTestSnapshot({ ...source, children: [inserted, ...source.children] }, {}, execution),
      );
      const restored = session.update({
        patched: [{ kind: 'remove', target: { kind: 'child', scopeId, index: 0 } }],
      });
      expect(computed).toBe(1);
      expect(restored.compilation).toEqual(first.compilation);
      expect(first.compilation).toEqual(compileTestSnapshot(source, {}, execution));
    } finally {
      session.dispose();
    }
  });

  it('两种会话模式产生相同的完整结果和诊断', () => {
    const expected = compileTestSnapshot(input);
    for (const mode of [ReconcilerMode.Full, ReconcilerMode.Incremental]) {
      const session = new SceneReconciler({}, { mode });
      const actual = session.mount(input);
      expect(actual.compilation.result).toEqual(expected.result);
      expect(actual.compilation.diagnostics).toEqual(expected.diagnostics);
      session.dispose();
    }
    expect(compileTestResult(input)).toEqual(expected.result);
  });

  it('非增量会话支持完整替换但拒绝批次更新，拒绝后仍保留已发布结果', () => {
    const session = new SceneReconciler();
    const initial = session.mount(input);
    expect(() => session.update({ patched: [] })).toThrow();
    expect(session.read()).toBe(initial);
    const replacement: IRScene = { version: 1, type: 'scene', children: [] };
    expect(session.replace(replacement).compilation.result).toEqual(compileTestResult(replacement));
    session.dispose();
  });

  it('含 Composite 的增量场景允许更新作者基础元素并保持领域产物', () => {
    const definition = defineComposite({
      namespace: 'mode-test',
      type: 'marker',
      schema: CompositeBaseSchema.extend({ namespace: literal('mode-test'), type: literal('marker') }),
      artifactSchema: literal('marker'),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [{ type: 'node', position: [40, 50], text: 'generated' }],
        artifact: 'marker',
      }),
    });
    const source: IRScene = {
      ...input,
      children: [...input.children, { namespace: 'mode-test', type: 'marker' }],
    };
    const options = { composites: [definition] };
    const execution = { shouldCaptureArtifacts: true };
    const session = new SceneReconciler(options, { mode: ReconcilerMode.Incremental, ...execution });
    const first = session.mount(source);
    expect(first.compilation.result).toEqual(compileTestResult(source, options, execution));
    expect(() => session.getScopeId([2])).toThrow('authored Scope');
    const changed: IRScene = {
      ...source,
      children: [{ type: 'coordinate', id: 'origin', position: [25, 30] }, ...source.children.slice(1)],
    };
    const updated = session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.getScopeId(), id: 'origin' },
          input: { type: 'coordinate', id: 'origin', position: [25, 30] },
        },
      ],
    });
    expect(updated.compilation.result).toEqual(compileTestResult(changed, options, execution));
    expect(updated.compilation.result.artifacts).toHaveLength(1);
    session.dispose();
  });

  it('Composite 试算重放在基础元素更新后重新执行，失败候选保持旧结果', () => {
    const definition = defineComposite({
      namespace: 'mode-test',
      type: 'probe',
      schema: CompositeBaseSchema.extend({ namespace: literal('mode-test'), type: literal('probe') }),
      artifactSchema: literal('probe'),
      prepare: source => source,
      layout: (_input, request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({
            type: 'node',
            id: 'generated',
            position: { direction: 'right', of: 'origin' },
            text: 'generated',
          })),
          naturalLayoutProposal,
        );
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
        return {
          kind: 'layout',
          layout: {
            allocationBounds: context.getAllocationBounds(probe.result),
            placements: [{ layout: probe.result }],
            outputInput: 'probe',
          },
        };
      },
      compose: (_input, chosen, context) => ({
        children: [context.placeChild(chosen.placements![0].layout)],
        artifact: chosen.outputInput,
      }),
    });
    const source: IRScene = { ...input, children: [input.children[0], { namespace: 'mode-test', type: 'probe' }] };
    const options = { composites: [definition] };
    for (const updateStrategy of ['auto', 'full'] as const) {
      const session = new SceneReconciler(options, {
        mode: ReconcilerMode.Incremental,
        updateStrategy,
        shouldCaptureProvenance: true,
      });
      const first = session.mount(source);
      const scopeId = session.getScopeId();
      expect(() =>
        session.update({
          patched: [{ kind: 'remove', target: { kind: 'child', scopeId, index: 1 } }],
        }),
      ).toThrow();
      expect(session.read()).toBe(first);
      expect(() =>
        session.update({
          patched: [{ kind: 'remove', target: { kind: 'id', scopeId, id: 'generated' } }],
        }),
      ).toThrow();
      expect(session.read()).toBe(first);
      const replacement = { type: 'coordinate' as const, id: 'origin', position: [70, 80] as [number, number] };
      const next = session.update({
        patched: [{ kind: 'update', target: { kind: 'id', scopeId, id: 'origin' }, input: replacement }],
      });
      expect(next.compilation).toEqual(
        compileTestSnapshot({ ...source, children: [replacement, source.children[1]] }, options, {
          shouldCaptureProvenance: true,
        }),
      );
      session.dispose();
    }
  });

  it('常规编译中的 Composite 异常在 Full 与 Incremental 模式下均原样透传，仅 layout 试算包装为可恢复失败', () => {
    const domainError = new RetikzError({
      code: 'TEST_DOMAIN_FAILURE',
      message: 'domain compile error',
      details: {},
    });
    const failingComposite = defineComposite({
      namespace: 'mode-test',
      type: 'failing',
      schema: CompositeBaseSchema.extend({ namespace: literal('mode-test'), type: literal('failing') }),
      artifactSchema: literal('failing'),
      prepare: () => {
        throw domainError;
      },
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: 'failing' }),
    });
    const probeComposite = defineComposite({
      namespace: 'mode-test',
      type: 'probe-catch',
      schema: CompositeBaseSchema.extend({ namespace: literal('mode-test'), type: literal('probe-catch') }),
      artifactSchema: literal('probe-catch'),
      prepare: source => source,
      layout: (_input, _request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({ namespace: 'mode-test', type: 'failing' })),
          naturalLayoutProposal,
        );
        expect(probe.kind).toBe(LayoutChildProbeKind.Failed);
        return emptyFixtureLayout();
      },
      compose: () => ({ children: [], artifact: 'probe-catch' }),
    });
    const probeRaiseComposite = defineComposite({
      namespace: 'mode-test',
      type: 'probe-raise',
      schema: CompositeBaseSchema.extend({ namespace: literal('mode-test'), type: literal('probe-raise') }),
      artifactSchema: literal('probe-raise'),
      prepare: source => source,
      layout: (_input, _request, context) => {
        const probe = context.tryLayoutChild(
          context.getOrCreateChild('child:0', () => ({ namespace: 'mode-test', type: 'failing' })),
          naturalLayoutProposal,
        );
        if (probe.kind === LayoutChildProbeKind.Failed) return context.raise(probe.failure);
        return emptyFixtureLayout();
      },
      compose: () => ({ children: [], artifact: 'probe-raise' }),
    });

    const regularSource: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'mode-test', type: 'failing' }],
    };
    for (const mode of [ReconcilerMode.Full, ReconcilerMode.Incremental]) {
      const session = new SceneReconciler({ composites: [failingComposite] }, { mode });
      expect(() => session.mount(regularSource)).toThrowError(domainError);
      session.dispose();
    }

    const probeSource: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'mode-test', type: 'probe-catch' }],
    };
    for (const mode of [ReconcilerMode.Full, ReconcilerMode.Incremental]) {
      const session = new SceneReconciler({ composites: [failingComposite, probeComposite] }, { mode });
      expect(() => session.mount(probeSource)).not.toThrow();
      session.dispose();
    }

    const probeRaiseSource: IRScene = {
      version: 1,
      type: 'scene',
      children: [{ namespace: 'mode-test', type: 'probe-raise' }],
    };
    for (const mode of [ReconcilerMode.Full, ReconcilerMode.Incremental]) {
      const session = new SceneReconciler({ composites: [failingComposite, probeRaiseComposite] }, { mode });
      expect(() => session.mount(probeRaiseSource)).toThrowError(
        expect.objectContaining({
          code: 'CORE_COMPILE_LAYOUT_PROBE_RECOVERABLE',
          cause: domainError,
        }),
      );
      session.dispose();
    }
  });
});
