import type { CompositeArtifact } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, number, strictObject } from 'zod';

import { CompositeBaseSchema, defineComposite } from '../../../../core/src';
import { ReconcilerMode, SceneReconciler } from '../../../src';
import { orderCompileArtifacts } from '../../../src/execute/shared';
import { compileTestResult, compileTestResultWithArtifacts } from '../../helpers/compilation';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

describe('Composite 产物交付', () => {
  it('默认关闭产物收集时省略 artifacts 属性，并跳过 schema 声明与非 JSON 校验', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const withoutSchema = defineComposite({
      namespace: 'test',
      type: 'no-schema',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('no-schema') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({
        children: [{ type: 'node', position: [0, 0] }],
        artifact: { fn: () => 1, circular } as never,
      }),
    });
    const scene = {
      version: 1 as const,
      type: 'scene' as const,
      children: [{ namespace: 'test', type: 'no-schema' }],
    };

    const fullDefault = compileTestResult(scene, { composites: [withoutSchema] });
    expect('artifacts' in fullDefault).toBe(false);
    expect(fullDefault.artifacts).toBeUndefined();
    expect(Object.keys(fullDefault)).toEqual(['scene']);

    const fullExplicitFalse = compileTestResult(
      scene,
      { composites: [withoutSchema] },
      { shouldCaptureArtifacts: false },
    );
    expect('artifacts' in fullExplicitFalse).toBe(false);
    expect(fullExplicitFalse.artifacts).toBeUndefined();

    const incremental = new SceneReconciler({ composites: [withoutSchema] }, { mode: ReconcilerMode.Incremental });
    try {
      const mounted = incremental.mount(scene);
      expect('artifacts' in mounted.compilation.result).toBe(false);
      expect(mounted.compilation.result.artifacts).toBeUndefined();
    } finally {
      incremental.dispose();
    }

    expect(() => compileTestResult(scene, { composites: [withoutSchema] }, { shouldCaptureArtifacts: true })).toThrow(
      /artifactSchema/,
    );
  });

  it('开启 shouldCaptureArtifacts 时对非 JSON 产物仍 fail-loud 抛错', () => {
    const withSchema = defineComposite({
      namespace: 'test',
      type: 'non-json',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('non-json') }),
      artifactSchema: strictObject({ count: number() }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: { count: () => 1 } as never }),
    });
    const scene = {
      version: 1 as const,
      type: 'scene' as const,
      children: [{ namespace: 'test', type: 'non-json' }],
    };

    expect(compileTestResult(scene, { composites: [withSchema] }).artifacts).toBeUndefined();
    expect(() => compileTestResult(scene, { composites: [withSchema] }, { shouldCaptureArtifacts: true })).toThrow(
      /non-JSON artifact/,
    );
  });

  it('分别交付多个实例的领域值和最终定位，并隔离冻结嵌套快照', () => {
    const payload = { nested: { count: 1 } };
    const definition = defineComposite({
      namespace: 'test',
      type: 'artifact',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('artifact') }),
      artifactSchema: strictObject({ nested: strictObject({ count: number() }) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [], artifact: payload }),
    });
    const result = compileTestResultWithArtifacts(
      {
        version: 1,
        type: 'scene',
        children: [
          { namespace: 'test', type: 'artifact' },
          { type: 'node', position: [0, 0] },
          { namespace: 'test', type: 'artifact' },
        ],
      },
      { composites: [definition] },
    );

    payload.nested.count = 2;
    expect(Object.keys(result).sort()).toEqual(['artifacts', 'scene']);
    expect(result.artifacts).toEqual(
      [0, 2].map(index => ({
        namespace: 'test',
        type: 'artifact',
        occurrence: { sourcePath: ['children', index], expansionPath: [] },
        value: { nested: { count: 1 } },
      })),
    );
    expect(Object.isFrozen(result.artifacts)).toBe(true);
    expect(Object.isFrozen(result.artifacts[0].occurrence.sourcePath)).toBe(true);
    expect(Object.isFrozen(result.artifacts[0].value.nested)).toBe(true);
  });

  it('区分缺省产物与 null 领域值，空场景在开启 shouldCaptureArtifacts 时交付冻结空数组', () => {
    const definition = defineComposite({
      namespace: 'test',
      type: 'nullable',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('nullable'),
        present: literal(true).optional(),
      }),
      artifactSchema: literal(null),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: node => (node.present ? { children: [], artifact: null } : { children: [] }),
    });
    const result = compileTestResultWithArtifacts(
      {
        version: 1,
        type: 'scene',
        children: [
          { namespace: 'test', type: 'nullable' },
          { namespace: 'test', type: 'nullable', present: true },
        ],
      },
      { composites: [definition] },
    );

    expect(result.artifacts).toEqual([
      {
        namespace: 'test',
        type: 'nullable',
        occurrence: { sourcePath: ['children', 1], expansionPath: [] },
        value: null,
      },
    ]);

    const empty = compileTestResultWithArtifacts({ version: 1, type: 'scene', children: [] });
    expect('artifacts' in empty).toBe(true);
    expect(empty.artifacts).toEqual([]);
    expect(Object.isFrozen(empty.artifacts)).toBe(true);

    const incrementalEmpty = new SceneReconciler(
      {},
      { mode: ReconcilerMode.Incremental, shouldCaptureArtifacts: true },
    );
    try {
      const mounted = incrementalEmpty.mount({ version: 1, type: 'scene', children: [] });
      expect('artifacts' in mounted.compilation.result).toBe(true);
      expect(mounted.compilation.result.artifacts).toEqual([]);
      expect(Object.isFrozen(mounted.compilation.result.artifacts)).toBe(true);
    } finally {
      incrementalEmpty.dispose();
    }
  });

  it('orderCompileArtifacts 对 0/1/N 条产物均返回新数组并保持 preorder 顺序', () => {
    const a: CompositeArtifact = {
      namespace: 'test',
      type: 'a',
      occurrence: { sourcePath: ['children', 2], expansionPath: [] },
      value: 2,
    };
    const b: CompositeArtifact = {
      namespace: 'test',
      type: 'a',
      occurrence: { sourcePath: ['children', 0], expansionPath: [] },
      value: 0,
    };

    const emptyInput: Array<CompositeArtifact> = [];
    const emptyOrdered = orderCompileArtifacts(emptyInput);
    expect(emptyOrdered).toEqual([]);
    expect(emptyOrdered).not.toBe(emptyInput);

    const singleInput: Array<CompositeArtifact> = [a];
    const singleOrdered = orderCompileArtifacts(singleInput);
    expect(singleOrdered).toEqual([a]);
    expect(singleOrdered).not.toBe(singleInput);

    const multiInput: Array<CompositeArtifact> = [a, b];
    const multiOrdered = orderCompileArtifacts(multiInput);
    expect(multiOrdered).toEqual([b, a]);
    expect(multiOrdered).not.toBe(multiInput);
  });

  it('通过 context.shouldCaptureArtifacts 向回调透传收集状态，并在 paintOnly 作用域内置为 false', () => {
    const observed: Array<Readonly<{ role: string; direct: boolean; scoped: boolean; themed: boolean }>> = [];
    const probe = defineComposite({
      namespace: 'test',
      type: 'capture-flag',
      schema: CompositeBaseSchema.extend({
        namespace: literal('test'),
        type: literal('capture-flag'),
        role: literal('normal').or(literal('paint-only')),
      }),
      artifactSchema: strictObject({ role: literal('normal').or(literal('paint-only')) }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (node, _layout, context) => {
        const scoped = context.withScope({ defaults: { style: { stroke: '#111111' } } });
        const themed = context.withTheme({ mode: 'dark' });
        observed.push({
          role: node.role,
          direct: context.shouldCaptureArtifacts,
          scoped: scoped.shouldCaptureArtifacts,
          themed: themed.shouldCaptureArtifacts,
        });
        return {
          children: [],
          ...(context.shouldCaptureArtifacts ? { artifact: { role: node.role } } : {}),
        };
      },
    });
    const host = defineComposite({
      namespace: 'test',
      type: 'paint-host',
      schema: CompositeBaseSchema.extend({ namespace: literal('test'), type: literal('paint-host') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_node, _layout, context) => ({
        children: [
          { namespace: 'test', type: 'capture-flag', role: 'normal' },
          context.createScope({ paintOnly: true }, [{ namespace: 'test', type: 'capture-flag', role: 'paint-only' }]),
        ],
      }),
    });
    const scene = {
      version: 1 as const,
      type: 'scene' as const,
      children: [{ namespace: 'test', type: 'paint-host' }],
    };

    const disabled = compileTestResult(scene, { composites: [probe, host] });
    expect(disabled.artifacts).toBeUndefined();
    expect(observed).toEqual([
      { role: 'normal', direct: false, scoped: false, themed: false },
      { role: 'paint-only', direct: false, scoped: false, themed: false },
    ]);

    observed.length = 0;
    const explicitFalse = compileTestResult(scene, { composites: [probe, host] }, { shouldCaptureArtifacts: false });
    expect(explicitFalse.artifacts).toBeUndefined();
    expect(observed).toEqual([
      { role: 'normal', direct: false, scoped: false, themed: false },
      { role: 'paint-only', direct: false, scoped: false, themed: false },
    ]);

    observed.length = 0;
    const enabled = compileTestResultWithArtifacts(scene, { composites: [probe, host] });
    expect(observed).toEqual([
      { role: 'normal', direct: true, scoped: true, themed: true },
      { role: 'paint-only', direct: false, scoped: false, themed: false },
    ]);
    expect(enabled.artifacts).toEqual([
      {
        namespace: 'test',
        type: 'capture-flag',
        occurrence: { sourcePath: ['children', 0], expansionPath: [{ kind: 'output', index: 0 }] },
        value: { role: 'normal' },
      },
    ]);
  });
});
