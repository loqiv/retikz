import type { Position } from '@retikz/math';

import type { CoordinateFrame, CoordinateRoleCapability } from '../../../contract';
import type { BuiltinPlotCoordinate } from '../../../schemas';

type RequiredCartesianRoleCapability = Required<CoordinateRoleCapability>;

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
