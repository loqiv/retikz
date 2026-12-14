import type { IRChartSource } from '@retikz/chart';
import type { CoreProviderContribution, IRChild } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { pickDefined } from '@retikz/foundation';
import { createPlotProviderContribution } from '@retikz/plot';
import type { InputPlotPanel } from '@retikz/plot-vanilla';
import type { InputEmbedContribution } from '@retikz/vanilla';

import type { InputChartRuntime } from './types';

/**
 * 组合 Chart 配方 provider、Plot provider 与路径裁剪扩展，生成统一的 Core 依赖贡献
 * @template TSource 当前 chartType 的精确 Chart Source IR 类型
 * @param input 包含数据集、lowering 选项与 Chart provider contribution 的运行时输入
 * @returns 合并后的 Core provider contribution
 */
export const buildChartProviderContribution = <TSource extends IRChartSource>(
  input: InputChartRuntime<TSource>,
): CoreProviderContribution => {
  const plot = createPlotProviderContribution(input.datasets, input.lowerOptions);
  return {
    roots: [...input.chartProviderContribution.roots, ...plot.roots],
    providers: [pathClipProvider, ...plot.providers, ...input.chartProviderContribution.providers],
  };
};

/**
 * 当传入了非空的 `panel` 配置时，用 Core `scope` 节点包裹图表子元素
 * @param chart 待包裹的图表 IR 节点
 * @param panel 可选的外层面板配置（位置、变换、层级、裁剪与主题）
 * @returns 配置有效时返回包裹后的 `scope` 节点，否则原样返回 `chart`
 */
export const wrapChartPanel = (chart: IRChild, panel: InputPlotPanel | undefined): IRChild => {
  if (panel === undefined) return chart;

  const fields = pickDefined(panel, ['transforms', 'position', 'zIndex', 'clip', 'theme']);
  return Object.keys(fields).length === 0 ? chart : { type: 'scope', ...fields, children: [chart] };
};

/**
 * 将 Chart 运行时输入组装为 `InputEmbedContribution`，并按节点路径绑定已准备好的 Plot 数据
 * @param runtime 包含 Source、数据集、provider 与可选面板配置的运行时输入
 * @returns 供 Core 场景编译消费的 `InputEmbedContribution`
 */
export const lowerChartInput = (runtime: InputChartRuntime): InputEmbedContribution => {
  const node = wrapChartPanel(runtime.source, runtime.panel);
  return {
    node,
    providerDependencies: buildChartProviderContribution(runtime),
    ...(runtime.preparedData === undefined
      ? {}
      : { runtimeInputs: [{ path: node === runtime.source ? [] : ['children', 0], input: runtime.preparedData }] }),
  };
};
