import { CHART_NAMESPACE, ChartType } from '@retikz/chart';
import type { IRSlopeChart, IRSlopeMark } from '@retikz/chart/line';
import { createSlopeChartProviderContribution, LineChartType } from '@retikz/chart/line';
import type { InputEmbed } from '@retikz/vanilla';

import type { InputChartCommon, InputTypedChart } from '../_authoring';
import {
  chartSourceOf,
  createChartInputEmbedAdapter,
  embedChart,
  normalizeChartPartitionEncodings,
} from '../_authoring';

/** 坡度图 `normalizeSlopeChart` 接受的无框架源组装输入类型 */
export type InputSlopeChart = InputTypedChart<IRSlopeChart>;

/** 坡度图 `slopeChart` 工厂函数接受的完整配置选项 */
export type SlopeChartOptions = InputChartCommon<IRSlopeChart> &
  Pick<InputSlopeChart, 'encodings' | 'properties' | 'guides' | 'marks'>;

/**
 * 将坡度图无框架输入归一化为精确的 `IRSlopeChart` Source IR
 * @param input 坡度图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的坡度图 Source IR
 */
export const normalizeSlopeChart = (input: InputSlopeChart): IRSlopeChart =>
  chartSourceOf(input, ChartType.Line, LineChartType.Slope, normalizeChartPartitionEncodings(input.encodings));

/**
 * 创建坡度图作者侧图元对象（自动填充 `kind: 'slope'`）
 * @param input 可选的覆盖开关、字段映射覆盖与样式属性，默认为空对象
 * @returns 完整的 `IRSlopeMark` 对象
 */
export const slopeMark = (input: Omit<IRSlopeMark, 'kind'> = {}): IRSlopeMark => ({
  ...input,
  kind: LineChartType.Slope,
});

/** 坡度图的同步 `InputEmbed` 适配器 */
export const slopeChartInputEmbedAdapter = createChartInputEmbedAdapter<SlopeChartOptions>(
  `${CHART_NAMESPACE}.${LineChartType.Slope}`,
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
