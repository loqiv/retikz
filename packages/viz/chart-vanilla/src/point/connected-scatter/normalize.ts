import type { IRConnectedScatterChart } from '@retikz/chart/point';

import { chartSourceOf, normalizeChartPartitionEncodings } from '../../_authoring';
import type { InputConnectedScatterChart } from './types';

/**
 * 将连接散点图无框架输入归一化为精确的 `IRConnectedScatterChart` Source IR
 * @param input 连接散点图作者输入（支持展示槽位、坐标系与分面字段简写）
 * @returns 归一化后的连接散点图 Source IR
 */
export const normalizeConnectedScatterChart = (input: InputConnectedScatterChart): IRConnectedScatterChart =>
  chartSourceOf(input, 'point', 'connected-scatter', normalizeChartPartitionEncodings(input.encodings));
