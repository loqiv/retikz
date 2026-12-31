import { DEFAULT_CANONICAL_THEME } from '@retikz/core';
import { resolveCoordinateRegistry } from '@retikz/plot';
import { describe, expect, it } from 'vitest';
import { literal, strictObject, string, number } from 'zod';

import { createChartSourceSchema, defineChartTheme, prepareChartData, RetikzChartErrorCode } from '../../src';
import { defineChartMark, defineChartRecipe } from '../../src/_chart/contract';
import { createChartProviderContribution, resolveChartProviderRegistry } from '../../src/_chart/providers';
import { resolveChartContent, resolveChartPresentation } from '../../src/_chart/resolve';

const sourceSchema = createChartSourceSchema(
  'point',
  strictObject({
    chartType: literal('demo'),
    encodings: strictObject({ x: string(), y: string() }),
    marks: strictObject({ kind: literal('annotation') })
      .array()
      .optional(),
  }),
);

const recipe = defineChartRecipe({
  family: 'point',
  chartType: 'demo',
  encodingSlots: ['x', 'y'],
  schema: sourceSchema,
  consumes: { encodings: ['x', 'y'], properties: [] },
  marks: [
    {
      definition: defineChartMark({
        kind: 'annotation',
        schema: strictObject({ kind: literal('annotation') }),
        resolve: () => ({ marks: [{ type: 'point', id: 'annotation', encodings: { position: { x: { value: 0 } } } }] }),
      }),
      inherit: {},
    },
  ],
  resolveEncodings: context => ({
    encodings: context.encodings,
    transform: [],
    scales: [],
    positionScales: {},
    removedRecipeScales: new Set<string>(),
  }),
  resolve: () => ({
    scaffold: {
      scales: [],
      spatial: { coordinate: { type: 'cartesian2D' }, replaceable: true },
      guides: { value: [], replaceable: true },
    },
    semanticMarks: [
      { kind: 'demo', plotMarks: [{ type: 'point', id: 'semantic', encodings: { position: { x: { value: 0 } } } }] },
    ],
  }),
});

const source = sourceSchema.parse({
  namespace: 'chart',
  type: 'point',
  data: { reference: 'rows' },
  presentation: { title: { text: 'Revenue' } },
  defaultChart: { presentation: { title: { style: { textColor: '#123456' }, layout: { textAlign: 'middle' } } } },
  recipe: { chartType: 'demo', encodings: { x: 'x', y: 'y' } },
});

const resolve = (input = source) => {
  const registry = resolveChartProviderRegistry([
    {
      family: 'point',
      recipe,
      chartThemeDefinitions: [
        defineChartTheme({
          name: 'clean',
          resolve: () => ({
            defaults: { layout: { gap: 8 } },
            defaultPlot: { palette: { categorical: ['#0f766e'] } },
          }),
        }),
      ],
    },
  ]);
  const content = resolveChartContent(input, {
    theme: { ...DEFAULT_CANONICAL_THEME, name: 'clean' },
    recipe,
    chartThemeDefinitions: [registry.themes.get('clean')!],
    registries: registry.registries,
  });
  return { ...content, presentation: resolveChartPresentation(input, content.plot, content.theme.defaults) };
};

describe('Chart 解析', () => {
  it('向 Plot 透明传递分组执行策略', () => {
    const input = sourceSchema.parse({
      ...source,
      dataExecution: { root: { mode: 'hybrid', external: 'sql' }, marks: { mode: 'builtin' } },
    });
    expect(resolve(input).plot.dataExecution).toEqual(input.dataExecution);
  });

  it('向 Plot 透明传递 plotExtension.padding 与 plotExtension.axisGap', () => {
    const input = sourceSchema.parse({
      ...source,
      plotExtension: { padding: { x: 16, y: 12 }, axisGap: 10 },
    });
    const resolved = resolve(input);
    expect(resolved.plot.padding).toEqual({ x: 16, y: 12 });
    expect(resolved.plot.axisGap).toBe(10);
  });
  it('仅将 Definition 和 Source 默认应用于现有的演示槽位', () => {
    const result = resolve();

    expect(result.theme.defaults.layout?.gap).toBe(8);
    expect(result.presentation.surface.background).toEqual({ fill: '#FFFFFF' });
    expect(result.presentation.surface.child).toMatchObject({ type: 'flex', gap: { column: 0, row: 8 } });
    expect(result.plot.defaultPlot).toEqual({ palette: { categorical: ['#0f766e'] } });
  });

  it('在 defaultChart 之后使用显式 Source 值并保留编写标记', () => {
    const result = resolve(
      sourceSchema.parse({
        ...source,
        background: { fill: '#f8fafc' },
        layout: { gap: 20 },
        presentation: { title: { text: 'Revenue', style: { textColor: '#abcdef' } } },
        recipe: { ...source.recipe, marks: [{ kind: 'annotation' }] },
      }),
    );

    expect(result.presentation.surface.background).toEqual({ fill: '#f8fafc' });
    expect(result.presentation.surface.child).toMatchObject({ type: 'flex', gap: { column: 0, row: 20 } });
    expect(result.plot.marks.map(mark => mark.id)).toEqual(['semantic', 'annotation']);

    const zeroGap = resolve(sourceSchema.parse({ ...source, layout: { gap: 0 } }));
    expect(zeroGap.presentation.surface.child).toMatchObject({ type: 'flex', gap: { column: 0, row: 0 } });
  });

  it('保持 plotExtension 辅助线替换独立于配方辅助线默认值', () => {
    const result = resolve(
      sourceSchema.parse({ ...source, plotExtension: { guides: [{ type: 'axis', dimension: 'x' }] } }),
    );

    expect(result.plot.guides).toEqual([{ type: 'axis', dimension: 'x' }]);
  });

  it('自定义 recipe 回调失败时保留原异常和阶段', () => {
    const cause = new Error('callback failed');
    const failingRecipe = {
      ...recipe,
      resolve: () => {
        throw cause;
      },
    };
    const registry = resolveChartProviderRegistry([
      { family: 'point', recipe: failingRecipe, chartThemeDefinitions: [] },
    ]);
    expect(() =>
      resolveChartContent(source, {
        theme: DEFAULT_CANONICAL_THEME,
        recipe: failingRecipe,
        chartThemeDefinitions: [],
        registries: registry.registries,
      }),
    ).toThrow(expect.objectContaining({ cause, details: { chartType: 'demo', stage: 'resolve' } }));
  });

  it('Chart 写回坐标 Source 时不物化自定义字段转换', () => {
    const registry = resolveChartProviderRegistry([{ family: 'point', recipe, chartThemeDefinitions: [] }]);
    const cartesian = registry.registries.coordinates.get('cartesian2D')!;
    const schema = strictObject({ type: literal('offset'), height: number().transform(v => v + 10) });
    const coordinates = resolveCoordinateRegistry([{ ...cartesian, type: 'offset', schema }]);
    const coordinate = { type: 'offset', height: 20 };
    const result = resolveChartContent(sourceSchema.parse({ ...source, coordinate }), {
      theme: DEFAULT_CANONICAL_THEME,
      recipe,
      chartThemeDefinitions: [],
      registries: { ...registry.registries, coordinates },
    });
    expect(result.plot.coordinate).toEqual(coordinate);
    expect(schema.parse(JSON.parse(JSON.stringify(result.plot.coordinate)))).toEqual({ type: 'offset', height: 30 });
  });

  it('分别定位追加 mark 的问题，保留原始 Plot issue 路径', () => {
    const mark = (view: string) => ({
      type: 'point',
      viewId: view,
      encodings: { position: { x: { value: 1 } } },
    });
    const invalid = sourceSchema.parse({ ...source, plotExtension: { marks: [mark('missing-a'), mark('missing-b')] } });
    expect(() => resolve(invalid)).toThrow(
      expect.objectContaining({
        details: expect.objectContaining({
          paths: [
            ['plotExtension', 'marks', 0, 'viewId'],
            ['plotExtension', 'marks', 1, 'viewId'],
          ],
        }),
        cause: expect.objectContaining({
          issues: [
            expect.objectContaining({ path: ['marks', 1, 'viewId'] }),
            expect.objectContaining({ path: ['marks', 2, 'viewId'] }),
          ],
        }),
      }),
    );
  });

  it('拒绝带有源路径的未使用的配方槽', () => {
    expect(() =>
      sourceSchema.parse({ ...source, recipe: { ...source.recipe, encodings: { x: 'x', y: 'y', extra: 'z' } } }),
    ).toThrow();
  });

  it('T02/T13/T14: 合法 Source 经 resolveChartPlot 复校验映射 plotExtension.guides、prepareChartData 诊断、不可替换轴拒绝与三层结合律预合并', async () => {
    // 1. 合法 Source 带新策略链轴并引用未注册 viewId -> 抵达 resolveChartPlot 复校验并映射路径与原始 ZodError
    const validSourceBadView = sourceSchema.parse({
      ...source,
      plotExtension: {
        guides: [
          {
            type: 'axis',
            dimension: 'x',
            viewId: 'missing-view',
            tickLabels: { layout: { avoid: [{ kind: 'stagger', rows: 2 }], bounds: { overflow: 'flush' } } },
          },
        ],
      },
    });
    let resolveErr: unknown;
    try {
      resolve(validSourceBadView);
    } catch (error) {
      resolveErr = error;
    }
    expect(resolveErr).toMatchObject({
      code: RetikzChartErrorCode.ResolvePlotInvalid,
      details: expect.objectContaining({ path: ['plotExtension', 'guides', 0, 'viewId'] }),
    });
    const resolveCause = (resolveErr as { cause?: { name?: string; issues?: ReadonlyArray<{ path?: unknown }> } })
      .cause;
    expect(resolveCause?.name).toBe('ZodError');
    expect(resolveCause?.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['guides', 0, 'viewId'] })]),
    );

    // 2. prepareChartData 校验非法旧键时抛出 ResolveInputInvalid 并带精确有序首条原始 issue 路径
    const demoContribution = createChartProviderContribution({ family: 'point', recipe, chartThemeDefinitions: [] });
    await expect(
      prepareChartData(
        {
          ...source,
          plotExtension: { guides: [{ type: 'axis', dimension: 'x', tickLabels: { layout: { rotate: false } } }] },
        } as never,
        { dataBindings: { rows: { kind: 'rows', rows: [{ x: 1, y: 2 }] } } },
        demoContribution,
      ),
    ).rejects.toMatchObject({
      code: RetikzChartErrorCode.ResolveInputInvalid,
      details: expect.objectContaining({
        path: ['plotExtension', 'guides', 0, 'tickLabels', 'layout'],
      }),
    });

    // 3. 配方声明 guides.replaceable: false 时仍拒收 plotExtension.guides
    const lockedGuidesRecipe = {
      ...recipe,
      resolve: (...args: Parameters<typeof recipe.resolve>) => {
        const out = recipe.resolve(...args);
        return { ...out, scaffold: { ...out.scaffold, guides: { value: [], replaceable: false } } };
      },
    };
    const lockedRegistry = resolveChartProviderRegistry([
      { family: 'point', recipe: lockedGuidesRecipe, chartThemeDefinitions: [] },
    ]);
    expect(() =>
      resolveChartContent(
        sourceSchema.parse({
          ...source,
          plotExtension: {
            guides: [{ type: 'axis', dimension: 'x', tickLabels: { layout: { avoid: [{ kind: 'stagger' }] } } }],
          },
        }),
        {
          theme: DEFAULT_CANONICAL_THEME,
          recipe: lockedGuidesRecipe,
          chartThemeDefinitions: [],
          registries: lockedRegistry.registries,
        },
      ),
    ).toThrow(expect.objectContaining({ code: RetikzChartErrorCode.ResolvePlotInvalid }));

    // 4. T13 (PG-5): Chart 主题 layout: 'auto' 与 plotExtension.defaultPlot { bounds: false } 预合并为 { avoid: 'auto', bounds: false }
    const resetTheme = defineChartTheme({
      name: 'reset-axis-layout',
      resolve: () => ({
        defaultPlot: { axis: { tickLabels: { layout: 'auto' } } },
      }),
    });
    const premergeRegistry = resolveChartProviderRegistry([
      { family: 'point', recipe, chartThemeDefinitions: [resetTheme] },
    ]);
    const premerged = resolveChartContent(
      sourceSchema.parse({
        ...source,
        plotExtension: { defaultPlot: { axis: { tickLabels: { layout: { bounds: false } } } } },
      }),
      {
        theme: { ...DEFAULT_CANONICAL_THEME, name: 'reset-axis-layout' },
        recipe,
        chartThemeDefinitions: [resetTheme],
        registries: premergeRegistry.registries,
      },
    );
    expect(premerged.plot.defaultPlot?.axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: false },
    });
  });
});
