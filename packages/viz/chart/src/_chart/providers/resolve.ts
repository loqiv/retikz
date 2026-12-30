import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type { ChartResolution } from '../resolve';
import { resolveSelectedChart } from '../resolve';
import type { IRChartSource } from '../schemas';
import { resolveChartThemeDefinitions } from './theme';
import type { ChartProviderResolveContext } from './types';

/** 校验 family 并从注册表中查找当前图表对应的配方定义；配方未注册或 family 不匹配时抛错 */
export const selectChartRecipe = (
  source: IRChartSource,
  registry: Pick<ChartProviderResolveContext['registry'], 'recipes' | 'family'>,
) => {
  const recipe = registry.recipes.get(source.recipe.chartType);
  if (recipe === undefined) {
    throw new RetikzChartError({
      code: RetikzChartErrorCode.ProviderDefinitionUnknown,
      message: `Chart recipe "${source.recipe.chartType}" is not active in this Chart provider`,
      details: { path: ['recipe', 'chartType'], chartType: source.recipe.chartType },
    });
  }

  if (source.type !== registry.family) {
    throw new RetikzChartError({
      code: RetikzChartErrorCode.ProviderFamilyMismatch,
      message: `Chart family "${source.type}" does not match provider family "${registry.family}"`,
      details: { path: ['type'], family: source.type, expected: registry.family },
    });
  }

  return recipe;
};

/** 使用当前 provider 注册表中的配方与主题上下文解析完整图表 */
export const resolveChartFromProvider = (
  source: IRChartSource,
  context: ChartProviderResolveContext,
): ChartResolution => {
  const { registry } = context;
  const recipe = selectChartRecipe(source, registry);
  return resolveSelectedChart(source, {
    theme: context.theme,
    recipe,
    chartThemeDefinitions: resolveChartThemeDefinitions(context.theme, registry.themes),
    registries: registry.registries,
  });
};
