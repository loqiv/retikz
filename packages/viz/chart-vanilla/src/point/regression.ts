import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRRegressionChart } from '@retikz/chart/point';
import { createRegressionChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 回归图 `normalizeRegressionChart` 接受的无框架源组装输入类型 */
export type InputRegressionChart = InputTypedChart<IRRegressionChart>;

/** 回归图 `regressionChart` 工厂函数接受的完整配置选项 */
export type RegressionChartOptions = InputChartCommon<IRRegressionChart> &
  Pick<InputRegressionChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将回归图无框架输入归一化为精确的 `IRRegressionChart` Source IR
 * @param input 回归图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的回归图 Source IR
 */
export const normalizeRegressionChart = (input: InputRegressionChart): IRRegressionChart =>
  chartSourceOf(input, ChartType.Point, PointChartType.Regression, normalizeChartPartitionEncodings(input.encodings));

/** 回归图的同步 `InputEmbed` 适配器 */
export const regressionChartInputEmbedAdapter = createChartInputEmbedAdapter<RegressionChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.Regression}`,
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
