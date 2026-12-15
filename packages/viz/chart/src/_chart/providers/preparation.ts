import type { CoreProviderContribution } from '@retikz/core';
import type { PlotsLoweringOptions, PlotDataPreparationOptions } from '@retikz/plot';
import { preparePlotData } from '@retikz/plot';
import { ZodError } from 'zod';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import { resolveSelectedChartPlot } from '../resolve';
import type { IRChartSource } from '../schemas';
import { makeChartDefinition } from './composite';
import { resolveChartRecipeRegistry } from './registry';
import { selectChartRecipe } from './resolve';
import type { ChartRecipeProviderContribution } from './types';

const recipeRegistryCache = new WeakMap<CoreProviderContribution, ReturnType<typeof resolveChartRecipeRegistry>>();

/**
 * 解析 Chart Source 对应的 Plot 数据作用域并异步准备全部数据集
 * @template TSource 数据执行器消费的原生源句柄类型，默认为 `never`
 * @param source 待准备数据的 Chart Source IR
 * @param request Plot 数据准备选项（包含数据源或执行器配置）
 * @param contribution 当前图表使用的 Core provider contribution，用于解析对应配方与校验输入
 * @param lowerOptions 透传给 Plot 数据准备阶段的 lowering 选项
 * @returns 就绪的 Plot 数据集结果
 * @throws {RetikzChartError} 当 `source` 未通过当前活跃配方 schema 校验、配方未注册或 family 不匹配时抛出
 */
export const prepareChartData = async <TSource = never>(
  source: IRChartSource,
  request: PlotDataPreparationOptions<TSource>,
  contribution: CoreProviderContribution,
  lowerOptions: PlotsLoweringOptions = {},
) => {
  let registry = recipeRegistryCache.get(contribution);
  if (registry === undefined) {
    const contributions: Array<ChartRecipeProviderContribution> = [];

    for (const provider of contribution.providers) {
      if (provider.makeDefinition === makeChartDefinition && provider.params !== undefined) {
        // 工厂身份关联其精确参数类型，避免通过参数结构识别其它 owner 的提供者
        contributions.push(provider.params as ChartRecipeProviderContribution);
      }
    }

    registry = resolveChartRecipeRegistry(contributions);
    recipeRegistryCache.set(contribution, registry);
  }
  let parsed: IRChartSource;
  try {
    parsed = registry.schema.parse(source);
  } catch (cause) {
    if (cause instanceof RetikzChartError) throw cause;
    throw new RetikzChartError({
      code: RetikzChartErrorCode.ResolveInputInvalid,
      message: 'Invalid Chart source for the active recipe provider',
      details: { path: cause instanceof ZodError ? (cause.issues[0]?.path ?? []) : [] },
      cause,
    });
  }
  const resolution = resolveSelectedChartPlot(parsed, {
    recipe: selectChartRecipe(parsed, registry),
    runtime: registry.runtime,
  });

  return preparePlotData(resolution.plot, request, lowerOptions);
};
