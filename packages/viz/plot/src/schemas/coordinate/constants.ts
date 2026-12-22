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

/** 几何连线的连接模式常量 */
export const CoordinateConnection = {
  /** 沿当前坐标系几何插值并投影连接（数据坐标端点的默认方式） */
  Coordinate: 'coordinate',
  /** 先投影端点或角点，再以屏幕空间直线直接连接（mark 锚点引用必须使用此方式） */
  Straight: 'straight',
} as const;

/** 几何连线的连接模式取值：沿坐标空间插值或投影后直线连接 */
export type CoordinateConnection = ValueOf<typeof CoordinateConnection>;
