import type { DataRecord } from '@retikz/data';

import type { CoordinateFrame, DimensionRole, PositionScale } from '../../../contract';
import { mapPositionInput, positionValue } from '../../../contract';
import { RetikzPlotError } from '../../../error';
import type { IRPlotMark, IRPlotPositionBinding } from '../../../schemas';

/** 读取已声明的角色位置输入 */
const positionForRole = (mark: IRPlotMark, role: string): IRPlotPositionBinding | undefined =>
  (mark.encodings?.position as Partial<Record<string, IRPlotPositionBinding>> | undefined)?.[role];

/** 校验行绑定图元中声明的静态位置常量（`{ value }`）、范围边界（`{ edge }`）及区间固定端点均可映射到有限坐标；静态配置非法时抛出错误 */
export const assertFixedRolesMapped = (mark: IRPlotMark, frame: CoordinateFrame): void => {
  for (const role of frame.roles) {
    const scale = frame.roleScales?.[role];
    if (scale === undefined) continue;
    const input = positionForRole(mark, role);
    if (input !== undefined && !('field' in input)) {
      const mapped = mapPositionInput(input, scale, undefined);
      if (!Number.isFinite(mapped)) {
        throw new RetikzPlotError(`Mark "${mark.id ?? mark.type}" fixed position role "${role}" cannot be mapped`);
      }
    }
    if (mark.type === 'interval') {
      const bound = (
        mark.encodings?.bounds as
          | Partial<Record<string, { from?: IRPlotPositionBinding; to?: IRPlotPositionBinding }>>
          | undefined
      )?.[role];
      for (const endpoint of ['from', 'to'] as const) {
        const endpointInput = bound?.[endpoint];
        if (endpointInput === undefined || 'field' in endpointInput) continue;
        const mapped = mapPositionInput(endpointInput, scale, undefined);
        if (!Number.isFinite(mapped)) {
          throw new RetikzPlotError(
            `Mark "${mark.id ?? mark.type}" fixed interval bound "${role}.${endpoint}" cannot be mapped`,
          );
        }
      }
    }
  }
};

/** 读取位置角色的有效固定值；字段绑定存在时不回退 */
export const fixedRoleValue = (mark: IRPlotMark, role: DimensionRole) => {
  const input = positionForRole(mark, role);
  return input === undefined || 'field' in input ? undefined : 'value' in input ? input.value : input;
};

/** 读取数据空间角色值，边缘引用不参与数据域推导 */
export const roleValue = (mark: IRPlotMark, role: DimensionRole, row: DataRecord | undefined): unknown =>
  positionValue(positionForRole(mark, role), row);

/**
 * 按坐标帧 `roles` 顺序提取图元在当前数据行的原始位置值数组
 * @param mark 图元声明
 * @param row 当前数据行；独立实例可为 `undefined`
 * @param frame 当前运行时坐标帧
 * @returns 按 `frame.roles` 顺序排列的原始角色值列表
 */
export const roleValues = (mark: IRPlotMark, row: DataRecord | undefined, frame: CoordinateFrame): Array<unknown> =>
  frame.roles.map(role => roleValue(mark, role, row));

/** 映射数据角色，并将固定边缘解析到最终尺度范围 */
export const mapMarkRoles = (
  mark: IRPlotMark,
  values: ReadonlyArray<unknown>,
  frame: CoordinateFrame,
): ReadonlyArray<number> | null => {
  if (!frame.roles.some(role => typeof fixedRoleValue(mark, role) === 'object'))
    return frame.mapRoles?.(values) ?? null;
  const mapped = frame.roles.map((role, index) => {
    const scale = frame.roleScales?.[role];
    const fixed = fixedRoleValue(mark, role);
    return typeof fixed === 'object'
      ? (scale?.range()[fixed.edge === 'start' ? 0 : 1] ?? NaN)
      : (scale?.coordinate(values[index]) ?? NaN);
  });
  return mapped.every(Number.isFinite) ? mapped : null;
};

/** 映射一个位置角色，固定边缘直接消费最终 range */
export const mappedRoleValue = (
  mark: IRPlotMark,
  role: DimensionRole,
  row: DataRecord | undefined,
  scale: PositionScale,
): number => mapPositionInput(positionForRole(mark, role), scale, row);
