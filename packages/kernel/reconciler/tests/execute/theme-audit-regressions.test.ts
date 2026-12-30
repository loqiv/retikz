import type { CanonicalPath, IRScene } from '@retikz/core';
import { defineComposite, isFatalProbeError, naturalLayoutProposal, RetikzCoreError } from '@retikz/core';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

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
});
