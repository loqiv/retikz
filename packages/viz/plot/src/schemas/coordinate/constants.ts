import type { ValueOf } from '@retikz/foundation';

/** 内置坐标系类型常量 */
export const BuiltinPlotCoordinate = {
  /** 二维笛卡尔空间（x 水平、y 垂直） */
  Cartesian2D: 'cartesian2D',
  /** 二维极坐标空间（angle 为角向、radius 为径向；默认由 x 映射 angle、y 映射 radius） */
  Polar2D: 'polar2D',
  /** 一维笛卡尔直线（单维沿轴线展开，另一屏幕维度固定在基线上，适用于 rug 或时间轴） */
  Cartesian1D: 'cartesian1D',
  /** 一维极坐标圆周（单角向维度分布在固定半径的圆周上，适用于周期或循环数据） */
  Polar1D: 'polar1D',
} as const;

/** 内置坐标系类型取值 */
export type BuiltinPlotCoordinate = ValueOf<typeof BuiltinPlotCoordinate>;

/** 图元几何与坐标系的投影空间模式常量 */
export const ProjectionMode = {
  /** 沿当前坐标系几何插值并投影形变（数据坐标几何的默认方式） */
  Coordinate: 'coordinate',
  /** 仅投影锚点或顶点位置，再于屏幕空间直接连接绘制（mark 锚点引用及屏幕样条必须使用此方式） */
  Screen: 'screen',
} as const;

/** 图元几何与坐标系的投影空间模式取值：坐标系形变或屏幕空间绘制 */
export type ProjectionMode = ValueOf<typeof ProjectionMode>;
