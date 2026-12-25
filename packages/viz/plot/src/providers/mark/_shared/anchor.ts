import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame } from '../../../contract';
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
