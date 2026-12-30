import type { CssColorValue, IRScene } from '@retikz/core';
import { CompositeBaseSchema, defineComposite, defineTheme, ThemeMode } from '@retikz/core';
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
        style: { fill: context.theme.tokens.color.emphasis.primary },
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

describe('主题保留失效与 T05-08', () => {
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
      style: { stroke: 'black' as const },
      arrow: { end: { fill: 'orange' as const } },
      children: [
        { type: 'step' as const, kind: 'move' as const, to: [0, 20] as [number, number] },
        { type: 'step' as const, kind: 'line' as const, to: [100, 20] as [number, number] },
      ],
    };
    const source = (color: CssColorValue, reset: boolean): IRScene => ({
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

  it('T05-08：根 Theme mode 或 inline tokens 变化触发重算并与 fresh compile 等价', () => {
    const initial: IRScene = {
      type: 'scene',
      version: 1,
      theme: { mode: ThemeMode.Light, tokens: { color: { emphasis: { primary: '#111111' } } } },
      children: [
        { namespace: 'theme-test', type: 'box' },
        { type: 'node', id: 'n1', position: [60, 0], style: { fill: '$color.emphasis.primary' } },
      ],
    };
    const nextMode: IRScene = {
      ...initial,
      theme: { mode: ThemeMode.Dark, tokens: { color: { emphasis: { primary: '#111111' } } } },
    };
    const nextTokens: IRScene = {
      ...initial,
      theme: { mode: ThemeMode.Light, tokens: { color: { emphasis: { primary: '#22aa88' } } } },
    };

    const modeUpdate = runUpdate(initial, nextMode);
    expect(modeUpdate.actual).toEqual(modeUpdate.expected);

    const tokenUpdate = runUpdate(initial, nextTokens);
    expect(tokenUpdate.actual).toEqual(tokenUpdate.expected);
    expect(JSON.stringify(tokenUpdate.actual.scene.primitives)).toContain('#22aa88');
  });

  it('T05-08：根 Theme 未变更时兄弟节点增量更新复用 Composite 缓存', () => {
    let composeCount = 0;
    const counted = defineComposite({
      namespace: 'theme-test',
      type: 'counted',
      schema: CompositeBaseSchema.extend({ namespace: literal('theme-test'), type: literal('counted') }),
      prepare: source => source,
      layout: emptyFixtureLayout,
      compose: (_node, _layout, context) => {
        composeCount += 1;
        return {
          children: [
            {
              type: 'node',
              id: 'c',
              position: [0, 0],
              style: { fill: context.theme.tokens.color.emphasis.primary },
            },
          ],
        };
      },
    });
    const session = new SceneReconciler({ composites: [counted] }, { mode: ReconcilerMode.Incremental });
    const child = { namespace: 'theme-test', type: 'counted' } as const;
    session.mount({
      type: 'scene',
      version: 1,
      theme: { mode: ThemeMode.Light, tokens: { spacing: 4 } },
      children: [child, { type: 'node', id: 'sibling', position: [80, 0], style: { fill: '#ff0000' } }],
    });
    expect(composeCount).toBe(1);

    session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.getScopeId(), id: 'sibling' },
          input: { type: 'node', id: 'sibling', position: [80, 0], style: { fill: '#00ff00' } },
        },
      ],
    });
    expect(composeCount).toBe(1);
    session.dispose();
  });

  it('B-02 回归：路径目标显式 boundary 中的 $radius.* 按场景自定义 theme.tokens.radius 解析', () => {
    const compileWithRadius = (radiusSeed: number) =>
      compileTestResult({
        type: 'scene',
        version: 1,
        theme: { tokens: { radius: radiusSeed } },
        children: [
          {
            type: 'node',
            id: 'box',
            position: [0, 0],
            shape: 'rectangle',
            layout: { minimumSize: { width: 40, height: 40 }, padding: 0 },
          },
          {
            type: 'path',
            children: [
              {
                type: 'step',
                kind: 'move',
                to: {
                  id: 'box',
                  anchor: 0,
                  boundary: { type: 'diamond', params: { cornerRadius: '$radius.lg' } },
                },
              },
              { type: 'step', kind: 'line', to: [80, 0] },
            ],
          },
        ],
      });

    const sharp = compileWithRadius(0);
    const rounded = compileWithRadius(12);
    const sharpPath = sharp.scene.primitives.find(p => p.type === 'path');
    const roundedPath = rounded.scene.primitives.find(p => p.type === 'path');
    expect(sharpPath).toBeDefined();
    expect(roundedPath).toBeDefined();
    // 圆角矩形的 top-right 边界锚点会随 cornerRadius 变化而向内收缩
    expect(sharpPath).not.toEqual(roundedPath);
  });

  it('B-07 回归：Weave 增量更新缓存已解析主题，不重复调用外部 ThemeDefinition.resolve', () => {
    let resolveCount = 0;
    const trackedTheme = defineTheme({
      name: 'tracked-theme',
      resolve: () => {
        resolveCount += 1;
        return { tokens: { color: { emphasis: { primary: '#0ea5e9' } } } };
      },
    });
    const session = new SceneReconciler({ themeDefinitions: [trackedTheme] }, { mode: ReconcilerMode.Incremental });
    session.mount({
      type: 'scene',
      version: 1,
      theme: { name: 'tracked-theme', mode: ThemeMode.Light },
      children: [
        { type: 'node', id: 'a', position: [0, 0], style: { fill: '$color.emphasis.primary' } },
        { type: 'node', id: 'b', position: [80, 0], style: { fill: '#ff0000' } },
      ],
    });
    expect(resolveCount).toBe(1);

    session.update({
      patched: [
        {
          kind: 'update',
          target: { kind: 'id', scopeId: session.getScopeId(), id: 'b' },
          input: { type: 'node', id: 'b', position: [80, 0], style: { fill: '#00ff00' } },
        },
      ],
    });
    expect(resolveCount).toBe(1);
    session.dispose();
  });
});
