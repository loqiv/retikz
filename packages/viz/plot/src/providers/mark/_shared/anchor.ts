import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateCell, CoordinateFrame } from '../../../contract';
import { canProjectCell, projectCoordinateCell } from '../../../contract';
import type { IRPlotMark } from '../../../schemas';
import { getFixedRoleValue, mapMarkRoles, readRoleValues } from './roles';

/** 按坐标系位置角色将单行图元位置投影为屏幕锚点坐标；无法投影时返回 `null` */
export const projectRoleAnchor = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
): Position | null => {
  const values = readRoleValues(mark, row, frame);
  if (!frame.roles.some(role => typeof getFixedRoleValue(mark, role) === 'object')) return frame.projectRoles(values);
  const mapped = mapMarkRoles(mark, values, frame);
  return mapped === null ? null : (frame.projectMappedRoles?.(mapped) ?? null);
};

/** 将逻辑正交单元经坐标帧投影为几何后提取锚点屏幕坐标；不支持或不可渲染时返回 `null` */
export const projectCellAnchor = (cell: CoordinateCell | null, frame: CoordinateFrame): Position | null => {
  if (cell === null || !canProjectCell(frame)) return null;
  const geometry = projectCoordinateCell(frame, cell);
  return geometry === null ? null : (geometry.anchor ?? geometry.position);
};
