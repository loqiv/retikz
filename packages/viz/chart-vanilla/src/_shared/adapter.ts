import type { IRChartSource } from '@retikz/chart';
import type { CoreProviderContribution, IRChild } from '@retikz/core';
import { pathClipProvider } from '@retikz/extension';
import { pickDefined } from '@retikz/foundation';
import { createPlotProviderContribution } from '@retikz/plot';
import type { InputPlotPanel } from '@retikz/plot-vanilla';
import type { InputEmbedContribution } from '@retikz/vanilla';

import type { InputChartRuntime } from './types';

/** 组合 Chart 配方 provider、Plot provider 与路径裁剪扩展，生成统一的 Core 依赖贡献 */
export const buildChartProviderContribution = <TSource extends IRChartSource>(
  input: InputChartRuntime<TSource>,
): CoreProviderContribution => {
  const plot = createPlotProviderContribution(input.datasets, input.lowerOptions);
  return {
    roots: [...input.chartProviderContribution.roots, ...plot.roots],
    providers: [pathClipProvider, ...plot.providers, ...input.chartProviderContribution.providers],
  };
};

/** 当传入非空 `panel` 配置时用 Core `scope` 节点包裹图表子元素，否则原样返回 */
export const wrapChartPanel = (chart: IRChild, panel: InputPlotPanel | undefined): IRChild => {
  if (panel === undefined) return chart;

  const fields = pickDefined(panel, ['transforms', 'position', 'zIndex', 'clip', 'theme']);
  return Object.keys(fields).length === 0 ? chart : { type: 'scope', ...fields, children: [chart] };
};

/** 将 Chart 运行时输入组装为 `InputEmbedContribution`，并按节点路径绑定已准备好的 Plot 数据 */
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
