import { describe, expect, it } from 'vitest';
import { literal } from 'zod';

import type { IRChild, IRScene, CanonicalTheme } from '../../../../core/src';
import { CompositeBaseSchema, defineComposite, defineTheme, ThemeMode } from '../../../../core/src';
import { compileTestResult } from '../../helpers/compilation';
import { emptyFixtureLayout } from '../../helpers/layout-fixture';

const sceneOf = (children: Array<IRChild>, theme?: IRScene['theme']): IRScene => ({
  type: 'scene',
  version: 1,
  ...(theme === undefined ? {} : { theme }),
  children,
});

const createProbe = (observed: Array<CanonicalTheme>) =>
  defineComposite({
    namespace: 'theme-test',
    type: 'probe',
    schema: CompositeBaseSchema.extend({ namespace: literal('theme-test'), type: literal('probe') }),
    prepare: source => source,
    layout: emptyFixtureLayout,
    compose: (_node, _layout, context) => {
      observed.push(context.theme);
      return { children: [{ type: 'node', position: [0, 0] }] };
    },
  });

describe('主题编译上下文', () => {
  it('从场景根级 theme 生成冻结的完整 7 域 CanonicalTheme 并向后代透传', () => {
    const observed: Array<CanonicalTheme> = [];
    compileTestResult(
      sceneOf([{ type: 'scope', children: [{ namespace: 'theme-test', type: 'probe' }] }], { mode: ThemeMode.Light }),
      {
        composites: [createProbe(observed)],
      },
    );

    expect(observed).toHaveLength(1);
    expect(observed[0]).toMatchObject({
      mode: ThemeMode.Light,
      tokens: {
        palette: {
          categorical: expect.arrayContaining(['hsl(210, 38%, 48%)', 'hsl(30, 78%, 55%)', 'hsl(150, 36%, 48%)']),
        },
        spacing: { base: 4, md: 8 },
        radius: { base: 6, md: 6 },
        stroke: { base: 1.5, normal: 1.5 },
      },
    });
    expect(Object.isFrozen(observed[0])).toBe(true);
    expect(Object.isFrozen(observed[0].tokens)).toBe(true);
  });

  it('通过同一 Core theme registry 解析外部命名主题并叠加内联 tokens / dark', () => {
    const observed: Array<CanonicalTheme> = [];
    const brand = defineTheme({
      name: 'brand',
      resolve: () => ({
        tokens: {
          color: {
            foreground: { muted: '#666666' },
            status: { error: '#aa0000', success: '#00aa00', warning: '#aaaa00' },
          },
          palette: { categorical: ['#112233'] },
        },
        dark: {
          color: {
            foreground: { muted: '#cccccc' },
            status: { error: '#ffaaaa' },
          },
          palette: { categorical: ['#aabbcc'] },
        },
      }),
    });

    compileTestResult(
      sceneOf([{ namespace: 'theme-test', type: 'probe' }], {
        name: 'brand',
        mode: ThemeMode.Dark,
        dark: { color: { custom: { accent: '#38bdf8' } } },
      }),
      {
        composites: [createProbe(observed)],
        themeDefinitions: [brand],
      },
    );

    expect(observed).toHaveLength(1);
    expect(observed[0]).toMatchObject({
      name: 'brand',
      mode: ThemeMode.Dark,
      tokens: {
        palette: { categorical: ['#aabbcc'] },
        color: {
          status: { error: '#ffaaaa' },
          foreground: { muted: '#cccccc' },
          custom: { accent: '#38bdf8' },
        },
      },
    });
  });
});
