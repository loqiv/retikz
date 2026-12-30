import type { TextBlockMeasurer } from '@retikz/core';
import type { BoundsInsets, BoundsRect, Position } from '@retikz/math';

import type { CoordinateAxisDescriptor, CoordinateFrame, CoordinateRoleCapability } from '../../../contract';
import type { BuiltinPlotCoordinate } from '../../../schemas';

type RequiredCartesianRoleCapability = Required<CoordinateRoleCapability>;

/** 绘图区布局所需的完整内部上下文 */
export type PlotAreaLayoutContext = {
  /** 分配给当前图的局部尺寸 */
  size: {
    /** 可用宽度，单位为 user units */
    width: number;
    /** 可用高度，单位为 user units */
    height: number;
  };
  /** 参与布局的轴，保留各自配置与刻度 */
  axes: ReadonlyArray<Pick<CoordinateAxisDescriptor, 'guide' | 'visibleTicks'>>;
  /** 图例、装饰与布局反馈合并后的四边额外预留 */
  reserve?: Partial<BoundsInsets>;
  /** 用户逐边覆盖自动计算的留白 */
  margin?: Partial<BoundsInsets>;
  /** 与实绘一致的文字测量环境 */
  text: {
    /** Core 提供的文本块逻辑尺寸测量能力 */
    measure: TextBlockMeasurer;
    /** 标签缺省字号 */
    fontSize: number;
  };
};

/** 绘图区及最终四边留白 */
export type PlotAreaLayout = {
  /** 当前分配区域内的绘图区 */
  plotArea: BoundsRect;
  /** 最终四边留白 */
  margins: BoundsInsets;
};

/** 二维笛卡尔内置坐标帧（仅在笛卡尔 provider 内部使用） */
export type CartesianCoordinateFrame = CoordinateFrame & {
  type: typeof BuiltinPlotCoordinate.Cartesian2D;
  roles: Readonly<{
    x: RequiredCartesianRoleCapability;
    y: RequiredCartesianRoleCapability;
    z?: never;
  }>;
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
  projectCell: NonNullable<CoordinateFrame['projectCell']>;
};

/** 一维笛卡尔内置坐标帧（仅在笛卡尔 provider 内部使用） */
export type Cartesian1DCoordinateFrame = CoordinateFrame & {
  type: typeof BuiltinPlotCoordinate.Cartesian1D;
  plotAreaGeometry: null;
  roles: Readonly<{
    x: RequiredCartesianRoleCapability;
    y?: never;
    z?: never;
  }>;
  angle: number;
  origin: Position;
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
};
