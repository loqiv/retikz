import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, PositionScale } from '../../contract';
import { getIntervalExtentBound, getPositionForRole, mapPositionInput, readPositionValue } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotMark } from '../../schemas';
import { PlotMark, PositionEdge } from '../../schemas';
import type { DimensionRole } from '../../shared';

/** 校验行绑定图元中声明的静态位置常量（`{ value }`）、范围边界（`{ edge }`）及区间固定端点均可映射到有限坐标；静态配置非法时抛出错误 */
export const assertFixedRolesMapped = (mark: IRPlotMark, frame: CoordinateFrame): void => {
  for (const role of frame.roles) {
    const scale = frame.roleScales?.[role];
    if (scale === undefined) continue;
    const extent = mark.type === PlotMark.Interval ? getIntervalExtentBound(mark, role) : undefined;
    if (extent === undefined) {
      const input = getPositionForRole(mark, role);
      if (input !== undefined && !('field' in input)) {
        const mapped = mapPositionInput(input, scale, undefined);
        if (!Number.isFinite(mapped)) {
          throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" fixed position role "${role}" cannot be mapped`);
        }
      }
      continue;
    }

    for (const endpoint of ['from', 'to'] as const) {
      const endpointInput = extent[endpoint];
      if ('field' in endpointInput) continue;
      const mapped = mapPositionInput(endpointInput, scale, undefined);
      if (!Number.isFinite(mapped)) {
        throw new RetikzPlotError(
          `Mark "${mark.id ?? mark.type}" fixed interval bound "${role}.${endpoint}" cannot be mapped`,
        );
      }
    }
  }
};

/** 读取位置角色的有效固定值；字段绑定存在时不回退 */
export const getFixedRoleValue = (mark: IRPlotMark, role: DimensionRole) => {
  const input = getPositionForRole(mark, role);
  return input === undefined || 'field' in input ? undefined : 'value' in input ? input.value : input;
};

/** 读取数据空间角色值，边缘引用不参与数据域推导 */
export const readRoleValue = (mark: IRPlotMark, role: DimensionRole, row: DataRecord | undefined): unknown => {
  const input = getPositionForRole(mark, role);
  return input === undefined ? undefined : readPositionValue(input, row);
};

/** 按坐标帧 `roles` 顺序提取图元在当前数据行的原始位置值数组 */
export const readRoleValues = (mark: IRPlotMark, row: DataRecord | undefined, frame: CoordinateFrame): Array<unknown> =>
  frame.roles.map(role => readRoleValue(mark, role, row));

/** 映射数据角色，并将固定边缘解析到最终尺度范围 */
export const mapMarkRoles = (
  mark: IRPlotMark,
  values: ReadonlyArray<unknown>,
  frame: CoordinateFrame,
): ReadonlyArray<number> | null => {
  if (!frame.roles.some(role => typeof getFixedRoleValue(mark, role) === 'object'))
    return frame.mapRoles?.(values) ?? null;
  const mapped = frame.roles.map((role, index) => {
    const scale = frame.roleScales?.[role];
    const fixed = getFixedRoleValue(mark, role);
    return typeof fixed === 'object'
      ? (scale?.range()[fixed.edge === PositionEdge.Start ? 0 : 1] ?? NaN)
      : (scale?.coordinate(values[index]) ?? NaN);
  });
  return mapped.every(Number.isFinite) ? mapped : null;
};

/** 映射一个位置角色，固定边缘直接消费最终 range */
export const mapRoleValue = (
  mark: IRPlotMark,
  role: DimensionRole,
  row: DataRecord | undefined,
  scale: PositionScale,
): number => {
  const input = getPositionForRole(mark, role);
  return input === undefined ? NaN : mapPositionInput(input, scale, row);
};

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
