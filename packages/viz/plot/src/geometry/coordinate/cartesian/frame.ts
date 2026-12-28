import type { PathCommand } from '@retikz/core';
import type { Position, Vector2 } from '@retikz/math';

import type { CoordinateFrame, PositionScale } from '../../../contract';
import { BuiltinPlotCoordinate } from '../../../schemas';
import { calculateUnitDirection } from '../../../shared';
import { requireCellInterval } from '../../projection';
import type { Cartesian1DCoordinateFrame, CartesianCoordinateFrame } from './types';

const UNIT_X: Readonly<Vector2> = [1, 0];
const UNIT_Y: Readonly<Vector2> = [0, 1];
const returnUnitX = (): Readonly<Vector2> => UNIT_X;
const returnUnitY = (): Readonly<Vector2> => UNIT_Y;
const identityScreenExtent = (_mappedValues: ReadonlyArray<number>, screenExtent: number): number => screenExtent;

const createCartesianCurveProjectors = (
  projectPoint: (mappedValues: ReadonlyArray<number>) => Position | null,
): {
  projectSegment: NonNullable<CoordinateFrame['projectSegment']>;
  projectPolyline: NonNullable<CoordinateFrame['projectPolyline']>;
} => ({
  projectSegment: ({ from, to }) => {
    const start = projectPoint(from);
    const end = projectPoint(to);
    return start && end
      ? [
          { kind: 'move', to: start },
          { kind: 'line', to: end },
        ]
      : null;
  },
  projectPolyline: (vertices, options) => {
    const commands: Array<PathCommand> = [];
    for (const vertex of vertices) {
      const projected = projectPoint(vertex);
      if (projected === null) continue;
      commands.push({ kind: commands.length === 0 ? 'move' : 'line', to: projected });
    }
    if (commands.length < 2) return null;
    if (options?.closed === true) commands.push({ kind: 'close' });
    return commands;
  },
});

/** 创建具备点投影与轴对齐矩形单元投影能力的二维笛卡尔运行时坐标帧 */
export const createCartesianCoordinate = (
  primary: PositionScale,
  secondary: PositionScale,
): CartesianCoordinateFrame => {
  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const x = primary.coordinate(values[0]);
    const y = secondary.coordinate(values[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };

  const projectPoint = (mappedValues: ReadonlyArray<number>): Position | null => {
    const x = mappedValues[0];
    const y = mappedValues[1];
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian2D,
    roles: {
      x: {
        scale: primary,
        cyclic: false,
        tangentAt: returnUnitX,
        boundaryNormalAt: returnUnitX,
        screenExtentToRoleUnits: identityScreenExtent,
      },
      y: {
        scale: secondary,
        cyclic: false,
        tangentAt: returnUnitY,
        boundaryNormalAt: returnUnitY,
        screenExtentToRoleUnits: identityScreenExtent,
      },
    },
    mapRoles,
    projectPoint,
    ...createCartesianCurveProjectors(projectPoint),
    projectCell: (cell, cellOptions) => {
      const [px0, px1] = requireCellInterval(cell, 'x');
      const [sy0, sy1] = requireCellInterval(cell, 'y');

      return {
        position: [(px0 + px1) / 2, (sy0 + sy1) / 2],
        shape:
          cellOptions?.cornerRadius === undefined
            ? 'rectangle'
            : { type: 'rectangle', params: { cornerRadius: cellOptions.cornerRadius } },
        minimumSize: { width: Math.abs(px1 - px0), height: Math.abs(sy1 - sy0) },
      };
    },
  };
};

/** 创建一维笛卡尔运行时坐标帧（无二维面积单元语义，不提供 `projectCell`） */
export const createCartesian1DCoordinate = (
  scale: PositionScale,
  angle: number,
  origin: Position,
): Cartesian1DCoordinateFrame => {
  const [directionX, directionY] = calculateUnitDirection(angle);
  const direction: Readonly<Vector2> = [directionX, directionY];
  const returnDirection = (): Readonly<Vector2> => direction;

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const position = scale.coordinate(values[0]);
    return Number.isFinite(position) ? [position] : null;
  };

  const projectPoint = (mappedValues: ReadonlyArray<number>): Position | null => {
    const position = mappedValues[0];
    if (!Number.isFinite(position)) return null;
    return [origin[0] + directionX * position, origin[1] + directionY * position];
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian1D,
    plotAreaGeometry: null,
    roles: {
      x: {
        scale,
        cyclic: false,
        tangentAt: returnDirection,
        boundaryNormalAt: returnDirection,
        screenExtentToRoleUnits: identityScreenExtent,
      },
    },
    angle,
    origin: [origin[0], origin[1]],
    mapRoles,
    projectPoint,
    ...createCartesianCurveProjectors(projectPoint),
  };
};
