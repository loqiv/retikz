import type { ValueOf } from '@retikz/foundation';

/** 图例呈现形态 */
export const LegendForm = {
  /** 离散色块 */
  Swatch: 'swatch',
  /** 连续色带 */
  Ramp: 'ramp',
  /** 梯度尺寸符号 */
  Size: 'size',
  /** 离散形状符号 */
  Symbol: 'symbol',
} as const;

/** 图例呈现形态取值 */
export type LegendForm = ValueOf<typeof LegendForm>;
