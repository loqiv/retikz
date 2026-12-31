import type { DataRecord } from '@retikz/data';

import type { CoordinateFrame, PositionScale } from '../../contract';
import { coordinateRoleNames } from '../../contract';
import type { IRPlotMark } from '../../schemas';
import type { DimensionRole } from '../../shared';
import { getPositionForRole, mapPositionFraction, mapPositionInput, readPositionValue } from './position';

/** 读取位置角色的有效固定值；字段绑定存在时不回退 */
export const getFixedRoleValue = (mark: IRPlotMark, role: DimensionRole) => {
  const input = getPositionForRole(mark, role);
  return input === undefined || 'field' in input ? undefined : 'value' in input ? input.value : input;
};

/** 读取数据空间角色值，范围比例引用不参与数据域推导 */
export const readRoleValue = (mark: IRPlotMark, role: DimensionRole, row: DataRecord | undefined): unknown => {
  const input = getPositionForRole(mark, role);
  return input === undefined ? undefined : readPositionValue(input, row);
};

/** 按坐标帧 `roles` 顺序提取图元在当前数据行的原始位置值数组 */
export const readRoleValues = (
  mark: IRPlotMark,
  row: DataRecord | undefined,
  frame: CoordinateFrame,
): Array<unknown> => {
  const roles = coordinateRoleNames(frame.roles);
  const values = new Array<unknown>(roles.length);
  for (let index = 0; index < roles.length; index += 1) {
    values[index] = readRoleValue(mark, roles[index], row);
  }
  return values;
};

/** 映射数据角色，并将固定范围比例解析到最终尺度范围 */
export const mapMarkRoles = (
  mark: IRPlotMark,
  values: ReadonlyArray<unknown>,
  frame: CoordinateFrame,
): ReadonlyArray<number> | null => {
  const roles = coordinateRoleNames(frame.roles);
  let hasFixedFraction = false;
  for (const role of roles) {
    if (typeof getFixedRoleValue(mark, role) === 'object') {
      hasFixedFraction = true;
      break;
    }
  }
  if (!hasFixedFraction) return frame.mapRoles(values);

  const mapped = new Array<number>(roles.length);
  for (let index = 0; index < roles.length; index += 1) {
    const role = roles[index];
    const scale = frame.roles[role]?.scale;
    const fixed = getFixedRoleValue(mark, role);
    const value =
      typeof fixed === 'object'
        ? scale === undefined
          ? NaN
          : mapPositionFraction(fixed.fraction, scale.range)
        : (scale?.map(values[index]) ?? NaN);
    if (!Number.isFinite(value)) return null;
    mapped[index] = value;
  }
  return mapped;
};

/** 映射一个位置角色，固定范围比例直接消费最终 range */
export const mapRoleValue = (
  mark: IRPlotMark,
  role: DimensionRole,
  row: DataRecord | undefined,
  scale: PositionScale,
): number => {
  const input = getPositionForRole(mark, role);
  return input === undefined ? NaN : mapPositionInput(input, scale, row);
};
