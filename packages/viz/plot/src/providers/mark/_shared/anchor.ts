import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateCell, CoordinateFrame } from '../../../contract';
import { cellGeometryAnchor, hasProjectCell } from '../../../contract';
import type { IRPlotMark } from '../../../schemas';
import { roleValues, fixedRoleValue, mapMarkRoles } from './roles';

/** 按坐标系位置角色将单行图元位置投影为屏幕锚点坐标；无法投影时返回 `null` */
export const roleAnchor = (mark: IRPlotMark, row: DataRecord | undefined, frame: CoordinateFrame): Position | null => {
  const values = roleValues(mark, row, frame);
  if (!frame.roles.some(role => typeof fixedRoleValue(mark, role) === 'object')) return frame.projectRoles(values);
  const mapped = mapMarkRoles(mark, values, frame);
  return mapped === null ? null : (frame.projectMappedRoles?.(mapped) ?? null);
};

/** 将逻辑正交单元经坐标帧投影为几何后提取锚点屏幕坐标；不支持或不可渲染时返回 `null` */
export const cellAnchor = (cell: CoordinateCell | null, frame: CoordinateFrame): Position | null =>
  cell === null || !hasProjectCell(frame) ? null : cellGeometryAnchor(frame.projectCell(cell));
