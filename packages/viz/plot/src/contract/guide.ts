import type { IRScope } from '@retikz/core';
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

/** 坐标轴引导组件下沉结果，包含可选网格层与坐标轴层 */
export type LoweredGuide = {
  /** 网格层 Scope；启用网格且存在刻度或定义域边界时非空，否则为 `null` */
  gridLayer: IRScope | null;
  /** 坐标轴层 Scope，包含轴线、刻度线与可选标签；无可见元素时为 `null` */
  axisLayer: IRScope | null;
};
