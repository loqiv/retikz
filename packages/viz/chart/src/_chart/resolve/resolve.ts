import type { CssColorValue } from '@retikz/core';
import type { NonEmptyReadonlyArray } from '@retikz/foundation';
import type { IRPlot } from '@retikz/plot';
import { mergePlotDefaults, resolvePlotTheme } from '@retikz/plot';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type { ChartSlotConsumption, ChartThemeResolution } from '../contract';
import type { IRChartSource } from '../schemas';
import { resolveChartMarks, resolveChartSemanticMarks } from './marks';
import { resolveChartPlot } from './plot';
import { resolveChartPresentation } from './presentation';
import { resolveChartTheme } from './theme';
import type { ChartResolution, SelectedChartResolveContext } from './types';

const isNonEmptyArray = <T>(items: ReadonlyArray<T>): items is NonEmptyReadonlyArray<T> => items.length > 0;

const assertConsumedSlots = (
  sourceRecipe: IRChartSource['recipe'],
  recipeConsumption: ChartSlotConsumption,
  markConsumption: ChartSlotConsumption,
): void => {
  for (const owner of ['encodings', 'properties'] as const) {
    const consumers = new Set([...recipeConsumption[owner], ...markConsumption[owner]]);
    const values = owner === 'encodings' ? sourceRecipe.encodings : (sourceRecipe.properties ?? {});

    for (const slot of Object.keys(values)) {
      if (consumers.has(slot)) continue;

      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolveInputInvalid,
        message: `Chart ${owner} slot "${slot}" has no active consumer`,
        details: { path: ['recipe', owner, slot], slot, owner },
      });
    }
  }
};

/** 解析数据准备与正式编译共用的完整 Plot IR 与非致命告警；配方解析、图元绑定、槽位消费或 Plot 校验失败时抛错 */
export const resolveSelectedChartPlot = <TSource extends IRChartSource>(
  source: TSource,
  context: Pick<SelectedChartResolveContext<TSource>, 'recipe' | 'registries'>,
  options?: Readonly<{
    defaultPlot?: ChartThemeResolution['defaultPlot'];
    palette?: NonEmptyReadonlyArray<CssColorValue>;
  }>,
): { plot: IRPlot; warnings: ChartResolution['warnings'] } => {
  const defaultPlot = options?.defaultPlot;
  const palette = options?.palette;
  const recipe = context.recipe;
  const runRecipe = <T>(stage: string, execute: () => T): T => {
    try {
      return execute();
    } catch (cause) {
      if (cause instanceof RetikzChartError) throw cause;
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolvePlotInvalid,
        message: `Chart recipe '${recipe.chartType}' failed in ${stage}`,
        details: { chartType: recipe.chartType, stage },
        cause,
      });
    }
  };
  const encodingResolution = runRecipe('resolveEncodings', () =>
    recipe.resolveEncodings({
      source,
      encodings: source.recipe.encodings,
      registries: context.registries,
    }),
  );
  const recipeResolution = runRecipe('resolve', () =>
    recipe.resolve({
      ...(source.id === undefined ? {} : { id: source.id }),
      data: source.data,
      encodings: encodingResolution.encodings,
      properties: source.recipe.properties ?? {},
      ...(palette === undefined ? {} : { palette }),
    }),
  );
  const markResolution = resolveChartMarks(source.recipe, recipe, encodingResolution.encodings, palette);
  assertConsumedSlots(source.recipe, recipe.consumes, markResolution.consumption);
  const semanticMarkResolution = resolveChartSemanticMarks(
    recipeResolution.semanticMarks,
    markResolution.authoredMarks,
  );
  const plot = resolveChartPlot(
    source,
    recipe,
    recipeResolution.scaffold,
    encodingResolution,
    semanticMarkResolution.marks,
    context.registries,
    defaultPlot,
  );
  return { plot, warnings: semanticMarkResolution.warnings };
};

/** 解析图表主题与受其影响的完整 Plot IR；配方解析或 Plot 校验失败时抛错 */
export const resolveChartContent = <TSource extends IRChartSource>(
  source: TSource,
  context: SelectedChartResolveContext<TSource>,
) => {
  const theme = resolveChartTheme(source.defaultChart, context);
  const mergedDefaultPlot = mergePlotDefaults(theme.defaultPlot, source.plotExtension?.defaultPlot);
  const plotThemes = context.registries.plotThemeDefinitions;
  const hasMatchingPlotTheme =
    context.theme.name !== undefined &&
    plotThemes !== undefined &&
    plotThemes.some(definition => definition.name === context.theme.name);
  const plotTheme = resolvePlotTheme(
    hasMatchingPlotTheme ? context.theme : { ...context.theme, name: undefined },
    { defaultPlot: mergedDefaultPlot },
    hasMatchingPlotTheme ? plotThemes : undefined,
  );
  const categorical = plotTheme.defaults.palette.categorical;
  const palette = isNonEmptyArray(categorical) ? categorical : undefined;
  const { plot, warnings } = resolveSelectedChartPlot(source, context, {
    ...(theme.defaultPlot === undefined ? {} : { defaultPlot: theme.defaultPlot }),
    ...(palette === undefined ? {} : { palette }),
  });
  return { theme, plot, warnings };
};

/** 执行已选定配方的完整图表解析，输出展示层 Surface 与编译告警；配方解析或 Plot 校验失败时抛错 */
export const resolveSelectedChart = <TSource extends IRChartSource>(
  source: TSource,
  context: SelectedChartResolveContext<TSource>,
): ChartResolution => {
  const { theme, plot, warnings } = resolveChartContent(source, context);
  return { warnings, presentation: resolveChartPresentation(source, plot, theme.defaults) };
};
