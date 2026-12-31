import type { BoundsInsets, BoundsRect, Position } from '@retikz/math';

import type { CoordinateAxisLayout, CoordinateFrame, CoordinateRoleCapability } from '../../../contract';
import type { BuiltinPlotCoordinate, PolarInterpolation } from '../../../schemas';

type RequiredPolarRoleCapability = Required<CoordinateRoleCapability>;

/** layoutPolarCoordinate 输入：硬基础边界与外侧角轴收敛回调 */
export type PolarLayoutContext = Readonly<{
  /** 本次分配的局部尺寸 */
  size: Readonly<{ width: number; height: number }>;
  /** 布局与装饰的四边预留 */
  reserve?: Partial<BoundsInsets>;
  /** 外部指定的可用矩形边界，提供时覆盖画布尺寸与边距扣减且不因外侧角轴收缩外半径 */
  bounds?: BoundsRect;
  /** 用户逐边覆盖留白 */
  margin?: Partial<BoundsInsets>;
  /** 外侧角轴实际半径相对 `outerRadius` 的比例（`polar2D` 为 `1`，`polar1D` 为 `coordinate.radius`） */
  axisRadiusScale?: number;
  /** 按当前圆心与外侧角轴实际半径装配全部外侧角轴，用于单调收敛外半径 */
  assembleOuterAngularAxes?: (center: Position, axisRadius: number) => ReadonlyArray<CoordinateAxisLayout | null>;
}>;

/** layoutPolarCoordinate 结果：圆心（屏幕坐标）+ 外半径（user units）+ 可用绘图区 */
export type PolarLayout = {
  /** 圆心（显式留白后的可用区域中心，屏幕坐标） */
  center: Position;
  /** 外半径（user units，满足圆与角向标签包围盒约束） */
  outerRadius: number;
  /** 扣除图例、边距或外部覆盖后的可用绘图区矩形 */
  plotArea: BoundsRect;
};

/** 二维极坐标内置坐标帧（仅在极坐标 provider 内部使用） */
export type PolarCoordinateFrame = CoordinateFrame & {
  type: typeof BuiltinPlotCoordinate.Polar2D;
  roles: Readonly<{
    x: RequiredPolarRoleCapability;
    y: RequiredPolarRoleCapability;
    z?: never;
  }>;
  center: Position;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  interpolation: PolarInterpolation;
  angularSkeleton: ReadonlyArray<number>;
  projectPolar: (thetaDeg: number, radius: number) => Position | null;
  projectCell: NonNullable<CoordinateFrame['projectCell']>;
};

/** 一维极坐标内置坐标帧（仅在极坐标 provider 内部使用） */
export type Polar1DCoordinateFrame = CoordinateFrame & {
  type: typeof BuiltinPlotCoordinate.Polar1D;
  plotAreaGeometry: null;
  roles: Readonly<{
    x: RequiredPolarRoleCapability;
    y?: never;
    z?: never;
  }>;
  center: Position;
  radius: number;
  startAngle: number;
  endAngle: number;
  interpolation: PolarInterpolation;
  angularSkeleton: ReadonlyArray<number>;
  projectPolar: (thetaDeg: number, radius: number) => Position | null;
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
};
