import { defineComposite } from '@retikz/core';
import { ReconcilerMode } from '@retikz/reconciler';
import { describe, expect, it, vi } from 'vitest';
import { literal, strictObject } from 'zod';

import { node, scene, SceneRuntime } from '../../src';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

describe('Kernel 主题审计回归（@retikz/vanilla）', () => {
  it('复合组件诊断的 onPublish 钩子在协调器提交后抛错时仍同步最新 current，后续增量更新不会因 stale 失败', () => {
    let shouldThrow = false;
    const hookComposite = defineComposite({
      namespace: 'test',
      type: 'hook',
      schema: strictObject({ namespace: literal('test'), type: literal('hook') }),
      prepare: (_source, context) => {
        if (shouldThrow) {
          context.warn('TEST_WARN', 'boom on publish', undefined, {
            onPublish: () => {
              throw new Error('publish-hook-boom');
            },
          });
        }
      },
      layout: emptyFixtureLayout,
      compose: () => ({ children: [] }),
    });

    const runtime = SceneRuntime.fromInput(scene([node({ id: 'a', position: [0, 0] })]), {
      compile: { composites: [hookComposite], onWarn: () => {} },
      reconciler: { mode: ReconcilerMode.Incremental },
    });
    const listener = vi.fn();
    runtime.subscribe(listener);
    try {
      const first = runtime.current;
      shouldThrow = true;
      expect(() =>
        runtime.replace(
          {
            type: 'scene',
            version: 1,
            children: [
              { type: 'node', id: 'b', position: [10, 0] },
              { namespace: 'test', type: 'hook' },
            ],
          },
          { composites: [hookComposite], onWarn: () => {} },
        ),
      ).toThrow('publish-hook-boom');

      // 协调器已提交 revision 1；runtime.current 与订阅者必须同步推进，且记录诊断
      expect(runtime.current.revision).toBe(first.revision + 1);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0]?.[0]).toBe(runtime.current);
      expect(runtime.diagnostics()).toMatchObject([{ phase: 'publish' }]);

      // 基于同步后的最新基线继续执行增量删除，不应误报 stale
      shouldThrow = false;
      const scopeId = runtime.getScopeId([], runtime.current);
      runtime.update({ patched: [{ kind: 'remove', target: { kind: 'id', id: 'b', scopeId } }] }, runtime.current);
      expect(runtime.current.revision).toBe(first.revision + 2);
      expect(runtime.current.compilation.result.scene.primitives).toHaveLength(0);
    } finally {
      runtime.dispose();
    }
  });
});
