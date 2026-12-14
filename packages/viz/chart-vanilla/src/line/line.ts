import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRLineChart, IRLineMark } from '@retikz/chart/line';
import { createLineChartProviderContribution, LineChartType } from '@retikz/chart/line';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 折线图 `normalizeLineChart` 接受的无框架源组装输入类型 */
export type InputLineChart = InputTypedChart<IRLineChart>;

/** 折线图 `lineChart` 工厂函数接受的完整配置选项 */
export type LineChartOptions = InputChartCommon<IRLineChart> &
  Pick<InputLineChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将折线图无框架输入归一化为精确的 `IRLineChart` Source IR
 * @param input 折线图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的折线图 Source IR
 */
export const normalizeLineChart = (input: InputLineChart): IRLineChart =>
  chartSourceOf(input, ChartType.Line, LineChartType.Line, normalizeChartPartitionEncodings(input.encodings));

/**
 * 创建折线图作者侧图元对象（自动填充 `kind: 'line'`）
 * @param input 可选的覆盖开关、字段映射覆盖与样式属性，默认为空对象
 * @returns 完整的 `IRLineMark` 对象
 */
export const lineMark = (input: Omit<IRLineMark, 'kind'> = {}): IRLineMark => ({ ...input, kind: LineChartType.Line });

/** 折线图的同步 `InputEmbed` 适配器 */
export const lineChartInputEmbedAdapter = createChartInputEmbedAdapter<LineChartOptions>(
  `${CHART_NAMESPACE}.${LineChartType.Line}`,
  normalizeLineChart,
  createLineChartProviderContribution,
);

/**
 * 创建可直接嵌入 Vanilla Scene 的折线图节点
 * @param options 折线图数据、字段映射、展示区域与样式配置
 * @returns 绑定折线图适配器的 `InputEmbed` 节点
 */
export const lineChart = (options: LineChartOptions): InputEmbed<LineChartOptions> =>
  embedChart(lineChartInputEmbedAdapter, options);
