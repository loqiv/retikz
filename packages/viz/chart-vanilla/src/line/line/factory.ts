import { createLineChartProviderContribution } from '@retikz/chart/line';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeLineChart } from './normalize';
import type { LineChartOptions } from './types';

/** 折线图的同步 `InputEmbed` 适配器 */
export const lineChartInputEmbedAdapter = createChartInputEmbedAdapter<LineChartOptions>(
  'chart.line',
  normalizeLineChart,
  createLineChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的折线图节点
 * @param options 折线图数据、字段映射、展示区域与样式配置
 * @returns 绑定折线图适配器的 `InputEmbed` 节点
 */
export const lineChart = (options: LineChartOptions): InputEmbed<LineChartOptions> =>
  embedChart(lineChartInputEmbedAdapter, options);
