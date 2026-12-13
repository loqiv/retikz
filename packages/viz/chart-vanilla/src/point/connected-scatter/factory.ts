import { createConnectedScatterChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeConnectedScatterChart } from './normalize';
import type { ConnectedScatterChartOptions } from './types';

/** 连接散点图的同步 `InputEmbed` 适配器 */
export const connectedScatterChartInputEmbedAdapter = createChartInputEmbedAdapter<ConnectedScatterChartOptions>(
  'chart.connected-scatter',
  normalizeConnectedScatterChart,
  createConnectedScatterChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的连接散点图节点
 * @param options 连接散点图数据、字段映射、展示区域与样式配置
 * @returns 绑定连接散点图适配器的 `InputEmbed` 节点
 */
export const connectedScatterChart = (
  options: ConnectedScatterChartOptions,
): InputEmbed<ConnectedScatterChartOptions> => embedChart(connectedScatterChartInputEmbedAdapter, options);
