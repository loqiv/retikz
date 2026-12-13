import { createBubbleChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeBubbleChart } from './normalize';
import type { BubbleChartOptions } from './types';

/** 气泡图的同步 `InputEmbed` 适配器 */
export const bubbleChartInputEmbedAdapter = createChartInputEmbedAdapter<BubbleChartOptions>(
  'chart.bubble',
  normalizeBubbleChart,
  createBubbleChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的气泡图节点
 * @param options 气泡图数据、字段映射、展示区域与样式配置
 * @returns 绑定气泡图适配器的 `InputEmbed` 节点
 */
export const bubbleChart = (options: BubbleChartOptions): InputEmbed<BubbleChartOptions> =>
  embedChart(bubbleChartInputEmbedAdapter, options);
