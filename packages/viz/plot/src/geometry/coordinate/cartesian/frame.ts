import type { PathCommand } from '@retikz/core';
import type { Position } from '@retikz/math';

import type { CellGeometry, CoordinateFrame, PositionScale } from '../../../contract';
import { BuiltinPlotCoordinate } from '../../../schemas';
import { calculateUnitDirection } from '../../../shared';
import { requireCellInterval } from '../../projection';
import type { Cartesian1DCoordinateFrame, CartesianCoordinateFrame } from './types';

const createCartesianCurveProjectors = (
  projectMappedRoles: (values: ReadonlyArray<number>) => Position | null,
): Required<Pick<CoordinateFrame, 'projectSegment' | 'projectPolyline'>> => ({
  projectSegment: (from, to) => {
    const start = projectMappedRoles(from);
    const end = projectMappedRoles(to);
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
      const projected = projectMappedRoles(vertex);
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

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => {
    const x = values[0];
    const y = values[1];
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  };

  const projectRoles = (values: ReadonlyArray<unknown>): Position | null => {
    const mapped = mapRoles(values);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian2D,
    roles: ['x', 'y'],
    primary,
    secondary,
    roleScales: { x: primary, y: secondary },
    projectRoles,
    mapRoles,
    projectMappedRoles,
    supportsClosedPath: true,
    ...createCartesianCurveProjectors(projectMappedRoles),
    tangentAt: role => (role === 'x' ? [1, 0] : role === 'y' ? [0, 1] : null),
    adjustmentBoundary: {
      isCyclic: () => false,
      unitNormal: role => (role === 'x' ? [1, 0] : role === 'y' ? [0, 1] : null),
      glyphExtentInRoleUnits: (role, _mappedRoles, screenExtent) =>
        role === 'x' || role === 'y' ? screenExtent : null,
    },
    projectCell: (cell, cellOptions) => {
      const [px0, px1] = requireCellInterval(cell, 'x');
      const [sy0, sy1] = requireCellInterval(cell, 'y');

      const geometry: CellGeometry = {
        position: [(px0 + px1) / 2, (sy0 + sy1) / 2],
        shape: 'rectangle',
        minimumSize: { width: Math.abs(px1 - px0), height: Math.abs(sy1 - sy0) },
      };
      if (cellOptions?.cornerRadius !== undefined) geometry.cornerRadius = cellOptions.cornerRadius;
      return geometry;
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

  const mapRoles = (values: ReadonlyArray<unknown>): ReadonlyArray<number> | null => {
    const position = scale.coordinate(values[0]);
    return Number.isFinite(position) ? [position] : null;
  };

  const projectMappedRoles = (values: ReadonlyArray<number>): Position | null => {
    const position = values[0];
    if (!Number.isFinite(position)) return null;
    return [origin[0] + directionX * position, origin[1] + directionY * position];
  };

  const projectRoles = (values: ReadonlyArray<unknown>): Position | null => {
    const mapped = mapRoles(values);
    return mapped === null ? null : projectMappedRoles(mapped);
  };

  return {
    type: BuiltinPlotCoordinate.Cartesian1D,
    supportsPlotArea: false,
    roles: ['x'],
    angle,
    origin: [origin[0], origin[1]],
    primary: scale,
    roleScales: { x: scale },
    projectRoles,
    mapRoles,
    projectMappedRoles,
    ...createCartesianCurveProjectors(projectMappedRoles),
    tangentAt: role => (role !== 'x' ? null : [directionX, directionY]),
    adjustmentBoundary: {
      isCyclic: () => false,
      unitNormal: role => (role !== 'x' ? null : [directionX, directionY]),
      glyphExtentInRoleUnits: (role, _mappedRoles, screenExtent) => (role === 'x' ? screenExtent : null),
    },
  };
};
