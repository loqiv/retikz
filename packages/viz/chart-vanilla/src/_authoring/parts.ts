import type { IRChartSource } from '@retikz/chart';
import type { CoreProviderContribution } from '@retikz/core';
import { pickDefined } from '@retikz/foundation';
import type { InputEmbed, InputEmbedAdapter } from '@retikz/vanilla';
import { embed } from '@retikz/vanilla';

import { lowerChartInput } from '../_shared';
import type { InputChartCommon, ChartRecipeFields } from './types';

/** 未显式提供 dataReference 时使用的稳定数据引用 */
const DEFAULT_CHART_DATA_REFERENCE = 'chart.data';

type ChartOptions = InputChartCommon<IRChartSource> & ChartRecipeFields;

/** 只投影进入 Source 的作者字段；运行时数据与宿主设置留在 adapter */
const chartInputOf = <TOptions extends ChartOptions>(input: TOptions, reference: string) => {
  const encodings: TOptions['encodings'] = input.encodings;
  return {
    ...pickDefined(input, ['title', 'subtitle', 'note', 'source', 'id']),
    data: {
      reference,
      ...(input.dataModel === undefined ? {} : { model: input.dataModel }),
    },
    ...pickDefined(input, ['dataExecution', 'layout', 'coordinate', 'background', 'defaultChart', 'plotExtension']),
    encodings,
    ...pickDefined(input, ['properties', 'guides', 'marks']),
  };
};

/**
 * 为具体图表配对精确的 Source 归一化入口与 provider，在场景处理时拆分领域与宿主输入
 * @template TOptions 当前图表的完整工厂选项
 * @param kind 嵌入类型标识
 * @param normalize 将当前图表的作者字段组装为 Source
 * @param createProvider 创建该配方的编译依赖
 * @returns 绑定当前图表选项类型的同步适配器
 */
export const createChartInputEmbedAdapter = <TOptions extends ChartOptions>(
  kind: string,
  normalize: (input: ReturnType<typeof chartInputOf<TOptions>>) => IRChartSource,
  createProvider: (
    definitions: ChartOptions['chartThemeDefinitions'],
    lowerOptions: ChartOptions['lowerOptions'],
  ) => CoreProviderContribution,
): InputEmbedAdapter<TOptions> => ({
  kind,
  lower: input => {
    const reference = input.dataReference ?? DEFAULT_CHART_DATA_REFERENCE;
    const source = normalize(chartInputOf(input, reference));
    return lowerChartInput({
      source,
      datasets: input.rows === undefined ? {} : { [reference]: input.rows },
      chartProviderContribution: createProvider(input.chartThemeDefinitions, input.lowerOptions),
      ...pickDefined(input, ['preparedData', 'lowerOptions', 'panel']),
    });
  },
});

/** 绑定具体图表的原始选项与同步适配器，匿名图表不生成 id 属性 */
export const embedChart = <TOptions extends ChartOptions>(
  adapter: InputEmbedAdapter<TOptions>,
  options: TOptions,
): InputEmbed<TOptions> =>
  embed({
    adapter,
    ...(options.id === undefined ? {} : { id: options.id }),
    props: options,
  });
