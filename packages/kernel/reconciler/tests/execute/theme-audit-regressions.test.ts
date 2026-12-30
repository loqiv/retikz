import type { CanonicalPath, IRScene } from '@retikz/core';
import { defineComposite, isFatalProbeError, naturalLayoutProposal, RetikzCoreError } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import { ReconcilerMode, RetikzReconcilerError, RetikzReconcilerErrorCode, SceneReconciler } from '../../src';
import { isCanonicalPathEqual } from '../../src/weave/element/path/compare';
import { compileTestResult } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

describe('Kernel 主题审计回归（@retikz/reconciler）', () => {
  it('复合组件位于 children[1] 时，布局试算中触发的致命默认值错误报告真实路径 children[1]', () => {
    const aSchema = strictObject({ namespace: literal('test'), type: literal('a') });
    const hostSchema = strictObject({ namespace: literal('test'), type: literal('host') });

    const card = defineComposite({
      namespace: 'test',
      type: 'a',
      schema: aSchema,
      defaultsSchema: strictObject({ fill: string().optional() }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: () => ({ children: [] }),
    });
    const host = defineComposite({
      namespace: 'test',
      type: 'host',
      schema: hostSchema,
      prepare: (_source, context) =>
        context.getOrCreateChild('bad', () => ({
          type: 'scope',
          defaults: { 'test:a': { fill: 3 } },
          children: [],
        })),
      layout: (handle, _request, context) => {
        context.tryLayoutChild(handle, naturalLayoutProposal);
        return emptyFixtureLayout();
      },
      compose: () => ({ children: [] }),
    });

    const source: IRScene = {
      type: 'scene',
      version: 1,
      children: [{ type: 'node' }, { namespace: 'test', type: 'host' }],
    };

    try {
      compileTestResult(source, { composites: [card, host] });
      expect.unreachable('Expected fatal defaults error');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzCoreError);
      expect(isFatalProbeError(error)).toBe(true);
      expect(error).toMatchObject({
        code: 'CORE_CONTRACT_ERROR',
        details: { irPath: ['children', 1, 'defaults', 'test:a', 'fill'] },
      });
    }
  });

  it('Path 仅变更语义 classes 时在 includePaint: false 下不使几何布局比较失效', () => {
    const base = {
      type: 'path',
      kind: 'stroke',
      children: [
        { type: 'step', kind: 'move', to: { x: 0, y: 0 } },
        { type: 'step', kind: 'line', to: { x: 10, y: 0 } },
      ],
      stroke: { kind: 'color', value: '#000000' },
      strokeWidth: 1,
      classes: ['a'],
    } as unknown as CanonicalPath;
    const next = { ...base, classes: ['b'] } as unknown as CanonicalPath;

    expect(isCanonicalPathEqual(base, next, { includePaint: false })).toBe(true);
    expect(isCanonicalPathEqual(base, next, { includePaint: true })).toBe(false);
  });

  it('onPublish 抛出非 RetikzError 时包装为 RetikzReconcilerError 并保留 cause，RetikzError 子类原样透传', () => {
    const rawCause = new Error('raw-hook-failure');
    const coreError = new RetikzCoreError('CORE_CONTRACT_ERROR', 'core-hook-failure');
    let mode: 'raw' | 'core' = 'raw';

    const comp = defineComposite({
      namespace: 'test',
      type: 'hookWrap',
      schema: strictObject({ namespace: literal('test'), type: literal('hookWrap') }),
      prepare: (_source, context) => {
        context.warn('HOOK_WARN', 'warn', undefined, {
          onPublish: () => {
            throw mode === 'raw' ? rawCause : coreError;
          },
        });
      },
      layout: emptyFixtureLayout,
      compose: () => ({ children: [] }),
    });

    const firstSession = new SceneReconciler({ composites: [comp], onWarn: () => {} });
    try {
      firstSession.mount({ type: 'scene', version: 1, children: [{ namespace: 'test', type: 'hookWrap' }] });
      expect.unreachable('Expected RetikzReconcilerError');
    } catch (error) {
      expect(error).toBeInstanceOf(RetikzReconcilerError);
      expect((error as RetikzReconcilerError).code).toBe(RetikzReconcilerErrorCode.Compile);
      expect((error as RetikzReconcilerError).cause).toBe(rawCause);
    } finally {
      firstSession.dispose();
    }

    mode = 'core';
    const secondSession = new SceneReconciler({ composites: [comp], onWarn: () => {} });
    try {
      secondSession.mount({ type: 'scene', version: 1, children: [{ namespace: 'test', type: 'hookWrap' }] });
      expect.unreachable('Expected RetikzCoreError');
    } catch (error) {
      expect(error).toBe(coreError);
    } finally {
      secondSession.dispose();
    }
  });

  it('Weave 增量将 Scope.defaults.path.style.color 切换为等价 Scope.class 时，路径箭头颜色与全量编译保持一致', () => {
    const theme: IRScene['theme'] = {
      classes: { accent: { path: { style: { color: '#2563eb' } } } },
    };
    const pathChild = {
      type: 'path' as const,
      arrow: { end: {} },
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [40, 0] as [number, number] },
      ],
    };
    const withScopeDefaults: IRScene = {
      type: 'scene',
      version: 1,
      theme,
      children: [
        {
          type: 'scope',
          id: 'zone',
          defaults: { path: { style: { color: '#2563eb' } } },
          children: [pathChild],
        },
      ],
    };
    const withScopeClass: IRScene = {
      type: 'scene',
      version: 1,
      theme,
      children: [
        {
          type: 'scope',
          id: 'zone',
          class: 'accent',
          children: [pathChild],
        },
      ],
    };

    const fullExpected = compileTestResult(withScopeClass).scene;
    const session = new SceneReconciler({}, { mode: ReconcilerMode.Incremental });
    try {
      session.mount(withScopeDefaults);
      const rootScopeId = session.getScopeId();
      const updated = session.update({
        patched: [
          {
            kind: 'update',
            target: { kind: 'id', scopeId: rootScopeId, id: 'zone' },
            input: withScopeClass.children[0],
          },
        ],
      });
      expect(updated.compilation.result.scene.primitives).toEqual(fullExpected.primitives);
    } finally {
      session.dispose();
    }
  });
});
