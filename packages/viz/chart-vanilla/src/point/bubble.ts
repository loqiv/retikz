import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRBubbleChart } from '@retikz/chart/point';
import { createBubbleChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 气泡图 `normalizeBubbleChart` 接受的无框架源组装输入类型 */
export type InputBubbleChart = InputTypedChart<IRBubbleChart>;

/** 气泡图 `bubbleChart` 工厂函数接受的完整配置选项 */
export type BubbleChartOptions = InputChartCommon<IRBubbleChart> &
  Pick<InputBubbleChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将气泡图无框架输入归一化为精确的 `IRBubbleChart` Source IR
 * @param input 气泡图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的气泡图 Source IR
 */
export const normalizeBubbleChart = (input: InputBubbleChart): IRBubbleChart =>
  chartSourceOf(input, ChartType.Point, PointChartType.Bubble, normalizeChartPartitionEncodings(input.encodings));

/** 气泡图的同步 `InputEmbed` 适配器 */
export const bubbleChartInputEmbedAdapter = createChartInputEmbedAdapter<BubbleChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.Bubble}`,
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
