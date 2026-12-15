import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRStripChart } from '@retikz/chart/point';
import { createStripChartProviderContribution, PointChartType } from '@retikz/chart/point';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import { chartSourceOf, createChartInputEmbedAdapter, embedChart } from '../_authoring';

/** 条带图 `normalizeStripChart` 接受的无框架源组装输入类型 */
export type InputStripChart = InputTypedChart<IRStripChart>;

/** 条带图 `stripChart` 工厂函数接受的完整配置选项 */
export type StripChartOptions = InputChartCommon<IRStripChart> &
  Pick<InputStripChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将条带图无框架输入归一化为精确的 `IRStripChart` Source IR
 * @param input 条带图作者输入（支持展示槽位与坐标系简写）
 * @returns 归一化后的条带图 Source IR
 */
export const normalizeStripChart = (input: InputStripChart): IRStripChart =>
  chartSourceOf(input, ChartType.Point, PointChartType.Strip, input.encodings);

/** 条带图的同步 `InputEmbed` 适配器 */
export const stripChartInputEmbedAdapter = createChartInputEmbedAdapter<StripChartOptions>(
  `${CHART_NAMESPACE}.${PointChartType.Strip}`,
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
