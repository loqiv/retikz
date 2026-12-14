import type { ValueOf } from '@retikz/foundation';

/** Line family 下各图表的全局唯一 `chartType` 标识 */
export const LineChartType = {
  /** 折线图 */
  Line: 'line',
  /** 坡度图 */
  Slope: 'slope',
} as const;

/** Line family 下的 `chartType` 标识取值 */
export type LineChartType = ValueOf<typeof LineChartType>;
