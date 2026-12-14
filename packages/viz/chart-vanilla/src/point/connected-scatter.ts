import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRConnectedScatterChart } from '@retikz/chart/point';
import { createConnectedScatterChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 连接散点图 `normalizeConnectedScatterChart` 接受的无框架源组装输入类型 */
export type InputConnectedScatterChart = InputTypedChart<IRConnectedScatterChart>;

/** 连接散点图 `connectedScatterChart` 工厂函数接受的完整配置选项 */
export type ConnectedScatterChartOptions = InputChartCommon<IRConnectedScatterChart> &
  Pick<InputConnectedScatterChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将连接散点图无框架输入归一化为精确的 `IRConnectedScatterChart` Source IR
 * @param input 连接散点图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的连接散点图 Source IR
 */
export const normalizeConnectedScatterChart = (input: InputConnectedScatterChart): IRConnectedScatterChart =>
  chartSourceOf(
    input,
    ChartType.Point,
    PointChartType.ConnectedScatter,
    normalizeChartPartitionEncodings(input.encodings),
  );

/** 连接散点图的同步 `InputEmbed` 适配器 */
export const connectedScatterChartInputEmbedAdapter = createChartInputEmbedAdapter<ConnectedScatterChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.ConnectedScatter}`,
  normalizeConnectedScatterChart,
  createConnectedScatterChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的连接散点图节点
 * @param options 连接散点图数据、字段映射、展示区域与样式配置
 * @returns 绑定连接散点图适配器的 `InputEmbed` 节点
 */
export const connectedScatterChart = (
  options: ConnectedScatterChartOptions,
): InputEmbed<ConnectedScatterChartOptions> => embedChart(connectedScatterChartInputEmbedAdapter, options);
