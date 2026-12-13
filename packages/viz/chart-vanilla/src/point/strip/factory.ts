import { createStripChartProviderContribution } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeStripChart } from './normalize';
import type { StripChartOptions } from './types';

/** 条带图的同步 `InputEmbed` 适配器 */
export const stripChartInputEmbedAdapter = createChartInputEmbedAdapter<StripChartOptions>(
  'chart.strip',
  normalizeStripChart,
  createStripChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的条带图节点
 * @param options 条带图数据、字段映射、抖动配置、展示区域与样式配置
 * @returns 绑定条带图适配器的 `InputEmbed` 节点
 */
export const stripChart = (options: StripChartOptions): InputEmbed<StripChartOptions> =>
  embedChart(stripChartInputEmbedAdapter, options);
