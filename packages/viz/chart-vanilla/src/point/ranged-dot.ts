import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRRangedDotChart } from '@retikz/chart/point';
import { createRangedDotChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 范围点图 `normalizeRangedDotChart` 接受的无框架源组装输入类型 */
export type InputRangedDotChart = InputTypedChart<IRRangedDotChart>;

/** 范围点图 `rangedDotChart` 工厂函数接受的完整配置选项 */
export type RangedDotChartOptions = InputChartCommon<IRRangedDotChart> &
  Pick<InputRangedDotChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将范围点图无框架输入归一化为精确的 `IRRangedDotChart` Source IR
 * @param input 范围点图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的范围点图 Source IR
 */
export const normalizeRangedDotChart = (input: InputRangedDotChart): IRRangedDotChart =>
  chartSourceOf(input, ChartType.Point, PointChartType.RangedDot, normalizeChartPartitionEncodings(input.encodings));

/** 范围点图的同步 `InputEmbed` 适配器 */
export const rangedDotChartInputEmbedAdapter = createChartInputEmbedAdapter<RangedDotChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.RangedDot}`,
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
