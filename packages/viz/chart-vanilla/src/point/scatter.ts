import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRScatterChart } from '@retikz/chart/point';
import { createScatterChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 散点图 `normalizeScatterChart` 接受的无框架源组装输入类型 */
export type InputScatterChart = InputTypedChart<IRScatterChart>;

/** 散点图 `scatterChart` 工厂函数接受的完整配置选项 */
export type ScatterChartOptions = InputChartCommon<IRScatterChart> &
  Pick<InputScatterChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将散点图无框架输入归一化为精确的 `IRScatterChart` Source IR
 * @param input 散点图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的散点图 Source IR
 */
export const normalizeScatterChart = (input: InputScatterChart): IRScatterChart =>
  chartSourceOf(input, ChartType.Point, PointChartType.Scatter, normalizeChartPartitionEncodings(input.encodings));

/** 散点图的同步 `InputEmbed` 适配器 */
export const scatterChartInputEmbedAdapter = createChartInputEmbedAdapter<ScatterChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.Scatter}`,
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
