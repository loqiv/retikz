import { createSlopeChartProviderContribution } from '@retikz/chart/line';
import type { InputEmbed } from '@retikz/vanilla';

import { createChartInputEmbedAdapter, embedChart } from '../../_authoring';
import { normalizeSlopeChart } from './normalize';
import type { SlopeChartOptions } from './types';

/** 坡度图的同步 `InputEmbed` 适配器 */
export const slopeChartInputEmbedAdapter = createChartInputEmbedAdapter<SlopeChartOptions>(
  'chart.slope',
  normalizeSlopeChart,
  createSlopeChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的坡度图节点
 * @param options 坡度图数据、字段映射、展示区域与样式配置
 * @returns 绑定坡度图适配器的 `InputEmbed` 节点
 */
export const slopeChart = (options: SlopeChartOptions): InputEmbed<SlopeChartOptions> =>
  embedChart(slopeChartInputEmbedAdapter, options);
