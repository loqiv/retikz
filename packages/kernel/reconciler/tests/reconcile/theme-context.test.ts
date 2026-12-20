import type { IRScene } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, ThemeMode } from '@retikz/core';
import { ReconcilerMode, SceneReconciler } from '@retikz/reconciler';
import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import { compileTestResult } from '../helpers/compilation';
import { emptyFixtureLayout } from '../helpers/layout-fixture';

const themedComposite = defineComposite({
  namespace: 'theme-test',
  type: 'box',
  schema: CompositeBaseSchema.extend({
    namespace: literal('theme-test'),
    type: literal('box'),
  }),
  prepare: source => source,
  layout: emptyFixtureLayout,
  compose: (_node, _layout, context) => ({
    children: [
      {
        type: 'node',
        id: 'box',
        position: [0, 0],
        style: { fill: context.theme.mode === ThemeMode.Dark ? '#111111' : '#eeeeee' },
      },
    ],
  }),
});

const runUpdate = (initial: IRScene, next: IRScene) => {
  const options = { composites: [themedComposite], onWarn: () => {} } as const;
  const session = new SceneReconciler(options, { mode: ReconcilerMode.Incremental });
  session.mount(initial);
  const result = session.replace(next);

  return { result, actual: session.read().compilation.result, expected: compileTestResult(next, options) };
};

describe('主题保留失效', () => {
  it('主色更新与宿主重置通过增量 update 切换继承色，显式覆盖保持不变并与完整编译等价', () => {
    const inheritedPath = {
      type: 'path' as const,
      id: 'inherited',
      arrow: { end: {} },
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [0, 0] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [100, 0] as [number, number] },
      ],
    };
    const explicitPath = {
      type: 'path' as const,
      id: 'explicit',
      style: { stroke: 'black' },
      arrow: { end: { fill: 'orange' } },
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [0, 20] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [100, 20] as [number, number] },
      ],
    };
    const source = (color: string, reset: boolean): IRScene => ({
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'scope',
          id: 'colors',
          defaults: { style: { color } },
          children: [
            {
              type: 'scope',
              defaults: { reset },
              children: [inheritedPath, explicitPath],
            },
          ],
        },
      ],
    });
    const session = new SceneReconciler({}, { mode: ReconcilerMode.Incremental });
    session.mount(source('red', false));
    const outerScopeId = session.getScopeId([0]);
    const innerScopeId = session.getScopeId([0, 0]);
    const first = session.read().compilation.result;
    expect(JSON.stringify(first.scene.primitives)).toContain('"red"');

    session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: outerScopeId },
          input: { type: 'scope', id: 'colors', defaults: { style: { color: 'blue' } } },
        },
      ],
    });
    const afterColor = session.read().compilation.result;
    expect(afterColor).toEqual(compileTestResult(source('blue', false)));
    expect(JSON.stringify(afterColor.scene.primitives)).toContain('"blue"');
    expect(JSON.stringify(afterColor.scene.primitives)).toContain('"orange"');

    session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId: innerScopeId },
          input: { type: 'scope', defaults: { reset: true } },
        },
      ],
    });
    expect(session.read().compilation.result).toEqual(compileTestResult(source('blue', true)));
    session.dispose();
  });

  it('根 Theme变化保守 full fallback且与 fresh compile等价', () => {
    const initial: IRScene = {
      type: 'scene',
      version: 1,
      theme: { mode: ThemeMode.Light },
      children: [{ namespace: 'theme-test', type: 'box' }],
    };
    const next: IRScene = { ...initial, theme: { mode: ThemeMode.Dark } };

    const update = runUpdate(initial, next);

    expect(update.actual).toEqual(update.expected);
  });

  it('Scope Theme 经增量 update 切换后更新 Composite 主题且与 fresh compile 等价', () => {
    const initial: IRScene = {
      type: 'scene',
      version: 1,
      children: [
        {
          type: 'scope',
          id: 'themed-scope',
          theme: { mode: ThemeMode.Light },
          children: [{ namespace: 'theme-test', type: 'box' }],
        },
      ],
    };
    const next: IRScene = {
      ...initial,
      children: [{ ...initial.children[0], theme: { mode: ThemeMode.Dark } }],
    };
    const options = { composites: [themedComposite], onWarn: () => {} } as const;
    const session = new SceneReconciler(options, { mode: ReconcilerMode.Incremental });
    session.mount(initial);
    const scopeId = session.getScopeId([0]);
    const before = session.read().compilation.result;

    session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'scope', scopeId },
          input: { type: 'scope', id: 'themed-scope', theme: { mode: ThemeMode.Dark } },
        },
      ],
    });
    const actual = session.read().compilation.result;
    expect(actual).toEqual(compileTestResult(next, options));
    expect(actual.scene.primitives).not.toEqual(before.scene.primitives);
    session.dispose();
  });
});
