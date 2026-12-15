import type { ValueOf } from '@retikz/foundation';

/** Point family 下各图表的全局唯一 `chartType` 标识 */
export const PointChartType = {
  /** 气泡图 */
  Bubble: 'bubble',
  /** 连接散点图 */
  ConnectedScatter: 'connected-scatter',
  /** 回归图 */
  Regression: 'regression',
  /** 范围点图 */
  RangedDot: 'ranged-dot',
  /** 散点图 */
  Scatter: 'scatter',
  /** 条带图 */
  Strip: 'strip',
} as const;

/** Point family 下的 `chartType` 标识取值 */
export type PointChartType = ValueOf<typeof PointChartType>;
