import type { ValueOf } from '@retikz/foundation';

/** plot 基础 namespace */
export const PLOT_NAMESPACE = 'plot' as const;

/** plot namespace 内的 composite 类型关键字 */
export const PlotType = {
  /** 顶层 grammar-of-graphics spec 节点 */
  Plot: 'plot',
} as const;

/** plot composite 类型 */
export type PlotType = ValueOf<typeof PlotType>;
