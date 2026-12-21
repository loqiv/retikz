import type { ValueOf } from '@retikz/foundation';

/** Standard Presentation 家族复合组件在 Core 中注册使用的类型标识 */
export const StandardPresentationType = {
  /** 静态笛卡尔坐标轴 */
  Axes: 'axes',
  /** 规则笛卡尔参考网格 */
  Grid: 'grid',
  /** 视觉图例 */
  Legend: 'legend',
  /** 承托面板 */
  Surface: 'surface',
} as const;

/** Standard Presentation 家族复合组件类型标识取值 */
export type StandardPresentationType = ValueOf<typeof StandardPresentationType>;
