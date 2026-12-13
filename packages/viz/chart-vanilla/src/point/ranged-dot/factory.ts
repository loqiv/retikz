import { createRangedDotChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeRangedDotChart } from './normalize';
import type { RangedDotChartOptions } from './types';

/** 范围点图的同步 `InputEmbed` 适配器 */
export const rangedDotChartInputEmbedAdapter = createChartInputEmbedAdapter<RangedDotChartOptions>(
  'chart.ranged-dot',
  normalizeRangedDotChart,
  createRangedDotChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的范围点图节点
 * @param options 范围点图数据、字段映射、展示区域与样式配置
 * @returns 绑定范围点图适配器的 `InputEmbed` 节点
 */
export const rangedDotChart = (options: RangedDotChartOptions): InputEmbed<RangedDotChartOptions> =>
  embedChart(rangedDotChartInputEmbedAdapter, options);
