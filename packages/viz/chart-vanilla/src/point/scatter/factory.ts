import { createScatterChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeScatterChart } from './normalize';
import type { ScatterChartOptions } from './types';

/** 散点图的同步 `InputEmbed` 适配器 */
export const scatterChartInputEmbedAdapter = createChartInputEmbedAdapter<ScatterChartOptions>(
  'chart.scatter',
  normalizeScatterChart,
  createScatterChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的散点图节点
 * @param options 散点图数据、字段映射、展示区域与样式配置
 * @returns 绑定散点图适配器的 `InputEmbed` 节点
 */
export const scatterChart = (options: ScatterChartOptions): InputEmbed<ScatterChartOptions> =>
  embedChart(scatterChartInputEmbedAdapter, options);
