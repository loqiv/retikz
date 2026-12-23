import type {
  CartesianCoordinateFrame,
  CoordinateFrame,
  Polar1DCoordinateFrame,
  PolarCoordinateFrame,
} from '../../../contract';
import { BuiltinPlotCoordinate } from '../../../schemas';

/** 判断运行时坐标帧是否为内置二维笛卡尔帧（仅匹配内置 `cartesian2D` 类型） */
export const isCartesianCoordinateFrame = (coordinate: CoordinateFrame): coordinate is CartesianCoordinateFrame =>
  coordinate.type === BuiltinPlotCoordinate.Cartesian2D;

/** 判断运行时坐标帧是否为内置二维极坐标帧 */
export const isPolarCoordinateFrame = (coordinate: CoordinateFrame): coordinate is PolarCoordinateFrame =>
  coordinate.type === BuiltinPlotCoordinate.Polar2D;

/** 判断运行时坐标帧是否为内置一维极坐标帧 */
export const isPolar1DCoordinateFrame = (coordinate: CoordinateFrame): coordinate is Polar1DCoordinateFrame =>
  coordinate.type === BuiltinPlotCoordinate.Polar1D;

/** 判断运行时坐标帧是否为非内置自定义坐标系创建的通用坐标帧 */
export const isGenericCoordinateFrame = (coordinate: CoordinateFrame): boolean =>
  coordinate.type !== BuiltinPlotCoordinate.Cartesian2D &&
  coordinate.type !== BuiltinPlotCoordinate.Polar2D &&
  coordinate.type !== BuiltinPlotCoordinate.Cartesian1D &&
  coordinate.type !== BuiltinPlotCoordinate.Polar1D;
