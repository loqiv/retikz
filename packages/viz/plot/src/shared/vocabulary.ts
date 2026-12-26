import type { ValueOf } from '@retikz/foundation';

/** 坐标系位置维度角色 */
export const DimensionRole = {
  /** 第一维度位置角色（笛卡尔水平轴或极坐标角向） */
  X: 'x',
  /** 第二维度位置角色（笛卡尔竖直轴或极坐标径向） */
  Y: 'y',
  /** 第三维度位置角色 */
  Z: 'z',
} as const;

/** 坐标系位置维度角色取值 */
export type DimensionRole = ValueOf<typeof DimensionRole>;

/** 判断字符串是否为有效的位置维度角色 */
export const isDimensionRole = (value: string): value is DimensionRole =>
  value === DimensionRole.X || value === DimensionRole.Y || value === DimensionRole.Z;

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
