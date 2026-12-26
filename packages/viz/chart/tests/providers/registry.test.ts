import { DEFAULT_CANONICAL_THEME, ThemeMode } from '@retikz/core';
import type { JsonObject } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string, toJSONSchema, ZodError } from 'zod';

import { defineChartTheme, RetikzChartErrorCode } from '../../src';
import { defineChartRecipe, eraseChartRecipeDefinition } from '../../src/_chart/contract';
import { resolveChartFromProvider, resolveChartProviderRegistry } from '../../src/_chart/providers';
import { createChartSourceSchema } from '../../src/_chart/schemas';
import { bubbleChartDefinition } from '../../src/point/bubble/recipe';
import { regressionChartDefinition } from '../../src/point/regression/recipe';
import { scatterChartDefinition } from '../../src/point/scatter/recipe';

const resolveDirectEncodings = (context: { encodings: Readonly<Record<string, unknown>> }) => ({
  encodings: context.encodings as JsonObject,
  transform: [],
  scales: [],
  positionScales: {},
  removedRecipeScales: new Set<string>(),
});

const sourceSchema = createChartSourceSchema(
  'point',
  strictObject({ chartType: literal('fixture'), encodings: strictObject({ x: string(), y: string() }) }),
);

const recipe = defineChartRecipe({
  family: 'point',
  chartType: 'fixture',
  encodingSlots: ['x', 'y'],
  schema: sourceSchema,
  consumes: { encodings: ['x', 'y'], properties: [] },
  marks: [],
  resolveEncodings: resolveDirectEncodings,
  resolve: () => ({
    scaffold: { scales: [], spatial: { coordinate: { type: 'cartesian2D' }, replaceable: true } },
    semanticMarks: [{ kind: 'fixture', plotMarks: [{ type: 'point', encodings: { position: { x: { value: 0 } } } }] }],
  }),
});

describe('活动的 Chart 提供者注册表', () => {
  it('为活动配方构建一个精确的点 schema 联合', () => {
    const registry = resolveChartProviderRegistry([
      { family: 'point', recipe: eraseChartRecipeDefinition(scatterChartDefinition), chartThemeDefinitions: [] },
      { family: 'point', recipe: eraseChartRecipeDefinition(bubbleChartDefinition), chartThemeDefinitions: [] },
      { family: 'point', recipe: eraseChartRecipeDefinition(regressionChartDefinition), chartThemeDefinitions: [] },
    ]);

    expect([...registry.recipes.keys()]).toEqual(['scatter', 'bubble', 'regression']);
    expect(
      registry.schema.safeParse({
        namespace: 'chart',
        type: 'point',
        data: { reference: 'rows' },
        recipe: { chartType: 'bubble', encodings: { x: 'income', y: 'life', size: 'population' } },
      }).success,
    ).toBe(true);

    const jsonSchema = JSON.stringify(toJSONSchema(registry.schema, { io: 'input' }));
    expect(jsonSchema).toContain('"scatter"');
    expect(jsonSchema).toContain('"bubble"');
    expect(jsonSchema).toContain('"regression"');
  });

  it('删除重复的相同食谱并拒绝重复的身份或系列不匹配', () => {
    expect(
      resolveChartProviderRegistry([
        { family: 'point', recipe, chartThemeDefinitions: [] },
        { family: 'point', recipe, chartThemeDefinitions: [] },
      ]).recipes.get('fixture'),
    ).toBe(recipe);
    expect(() =>
      resolveChartProviderRegistry([
        { family: 'point', recipe, chartThemeDefinitions: [] },
        {
          family: 'point',
          recipe: defineChartRecipe({ ...recipe, resolve: recipe.resolve }),
          chartThemeDefinitions: [],
        },
      ]),
    ).toThrow();
    expect(() => resolveChartProviderRegistry([{ family: 'line', recipe, chartThemeDefinitions: [] }])).toThrow(
      /family|line|point/i,
    );
    const aliased = { ...eraseChartRecipeDefinition(scatterChartDefinition), chartType: 'alias' };
    expect(() =>
      resolveChartProviderRegistry([{ family: 'point', recipe: aliased, chartThemeDefinitions: [] }]),
    ).toThrow(/chartType.*alias/i);
  });

  it('通过提供者条目解析 Core 样式链、明暗响应 Chart 主题默认值和 Plot 扩展', () => {
    const base = defineChartTheme({
      name: 'base',
      resolve: theme => ({
        defaults: {
          background: { fill: theme.mode === ThemeMode.Dark ? '#101010' : '#f4f4f5' },
          layout: { gap: 4 },
        },
        defaultPlot: { palette: { sequential: 'plasma' } },
      }),
    });
    const clean = defineChartTheme({
      name: 'clean',
      base: 'base',
      resolve: theme => ({
        defaults: { layout: { padding: 8 } },
        defaultPlot: { palette: { categorical: [theme.mode === ThemeMode.Dark ? '#eeeeee' : '#222222'] } },
      }),
    });
    const registry = resolveChartProviderRegistry([
      {
        family: 'point',
        recipe: eraseChartRecipeDefinition(scatterChartDefinition),
        chartThemeDefinitions: [base, clean],
      },
    ]);
    const source = registry.schema.parse({
      namespace: 'chart',
      type: 'point',
      data: { reference: 'rows' },
      defaultChart: { layout: { gap: 10 } },
      recipe: { chartType: 'scatter', encodings: { x: 'x', y: 'y' } },
      plotExtension: {
        defaultPlot: { palette: { sequential: 'inferno' } },
        plotRules: [{ select: { dimension: 'x' }, axis: { grid: false } }],
      },
    });
    const lightResolution = resolveChartFromProvider(source, {
      theme: { ...DEFAULT_CANONICAL_THEME, name: 'clean', mode: ThemeMode.Light },
      registry,
    });
    const darkResolution = resolveChartFromProvider(source, {
      theme: { ...DEFAULT_CANONICAL_THEME, name: 'clean', mode: ThemeMode.Dark },
      registry,
    });

    expect(lightResolution.presentation.surface).toMatchObject({
      background: { fill: '#f4f4f5' },
      padding: 8,
      child: {
        defaultPlot: { palette: { sequential: 'inferno', categorical: ['#222222'] } },
        plotRules: source.plotExtension?.plotRules,
      },
    });
    expect(darkResolution.presentation.surface).toMatchObject({
      background: { fill: '#101010' },
      padding: 8,
      child: {
        defaultPlot: { palette: { sequential: 'inferno', categorical: ['#eeeeee'] } },
      },
    });
  });

  it('在注册表边界与解析阶段包装无效的 Definition 形状或主题回调异常', () => {
    const invalid = Object.defineProperty({ name: 'invalid' }, 'defaults', {
      enumerable: true,
      value: { recipe: {} },
    }) as never;

    expect(() =>
      resolveChartProviderRegistry([{ family: 'point', recipe, chartThemeDefinitions: [invalid] }]),
    ).toThrowError(
      expect.objectContaining({ code: RetikzChartErrorCode.ProviderRegistryInvalid, cause: expect.any(ZodError) }),
    );

    const cause = new Error('chart theme failed');
    const throwingTheme = defineChartTheme({
      name: 'throwing',
      resolve: () => {
        throw cause;
      },
    });
    const invalidPayloadTheme = defineChartTheme({
      name: 'bad-payload',
      resolve: () => ({ defaults: { recipe: {} } }) as never,
    });
    const registry = resolveChartProviderRegistry([
      {
        family: 'point',
        recipe: eraseChartRecipeDefinition(scatterChartDefinition),
        chartThemeDefinitions: [throwingTheme, invalidPayloadTheme],
      },
    ]);
    const source = registry.schema.parse({
      namespace: 'chart',
      type: 'point',
      data: { reference: 'rows' },
      recipe: { chartType: 'scatter', encodings: { x: 'x', y: 'y' } },
    });

    expect(() =>
      resolveChartFromProvider(source, {
        theme: { ...DEFAULT_CANONICAL_THEME, name: 'throwing' },
        registry,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzChartErrorCode.ResolveInputInvalid,
        details: expect.objectContaining({ theme: 'throwing' }),
        cause,
      }),
    );
    expect(() =>
      resolveChartFromProvider(source, {
        theme: { ...DEFAULT_CANONICAL_THEME, name: 'bad-payload' },
        registry,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzChartErrorCode.ResolveInputInvalid,
        details: expect.objectContaining({ theme: 'bad-payload' }),
        cause: expect.any(ZodError),
      }),
    );
    expect(() =>
      resolveChartFromProvider(source, {
        theme: { ...DEFAULT_CANONICAL_THEME, name: 'missing' },
        registry,
      }),
    ).toThrowError(
      expect.objectContaining({
        code: RetikzChartErrorCode.ProviderDefinitionUnknown,
        details: expect.objectContaining({ available: ['bad-payload', 'throwing'] }),
      }),
    );
  });
});
