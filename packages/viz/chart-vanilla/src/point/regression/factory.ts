import { createRegressionChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeRegressionChart } from './normalize';
import type { RegressionChartOptions } from './types';

/** 回归图的同步 `InputEmbed` 适配器 */
export const regressionChartInputEmbedAdapter = createChartInputEmbedAdapter<RegressionChartOptions>(
  'chart.regression',
  normalizeRegressionChart,
  createRegressionChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的回归图节点
 * @param options 回归图数据、字段映射、拟合配置、展示区域与样式配置
 * @returns 绑定回归图适配器的 `InputEmbed` 节点
 */
export const regressionChart = (options: RegressionChartOptions): InputEmbed<RegressionChartOptions> =>
  embedChart(regressionChartInputEmbedAdapter, options);
