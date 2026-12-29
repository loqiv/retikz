import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import type { MappedRoleValue, PositionScale } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotIntervalBoundEncoding, IRPlotIntervalMark, IRPlotMark, IRPlotPositionBinding } from '../../schemas';
import { PlotMark, PositionEdge } from '../../schemas';
import { DimensionRole } from '../../shared';

/** 区间图元单个坐标角色的显式 `[from, to]` 边界编码 */
type IntervalExtentBound = Extract<IRPlotIntervalBoundEncoding, { from: IRPlotPositionBinding }>;

/** 读取图元在指定坐标角色上声明的单点位置输入 */
export const getPositionForRole = (mark: IRPlotMark, role: DimensionRole): IRPlotPositionBinding | undefined => {
  switch (mark.type) {
    case PlotMark.Link:
      return undefined;
    case PlotMark.Interval:
      return role === DimensionRole.Z ? undefined : mark.encodings?.position?.[role];
    default:
      return mark.encodings.position?.[role];
  }
};

/** 读取区间图元在指定坐标角色上声明的显式 `[from, to]` 边界编码 */
export const getIntervalExtentBound = (
  mark: IRPlotIntervalMark,
  role: DimensionRole,
): IntervalExtentBound | undefined => {
  if (role === DimensionRole.Z) return undefined;
  const bound = mark.encodings?.bounds?.[role];
  return bound !== undefined && 'from' in bound ? bound : undefined;
};

/** 读取区间图元在指定坐标角色上声明的分组子带字段 */
export const getIntervalGroupField = (mark: IRPlotIntervalMark, role: DimensionRole): string | undefined => {
  if (role === DimensionRole.Z) return undefined;
  const bound = mark.encodings?.bounds?.[role];
  return bound !== undefined && 'group' in bound ? bound.group : undefined;
};

/** 读取位置输入在数据空间中的原始值；字段引用缺少 `row` 时抛出 `RetikzPlotError` */
export const readPositionValue = (input: IRPlotPositionBinding, row?: DataRecord): unknown => {
  if ('edge' in input) return undefined;
  if ('value' in input) return input.value;
  if (row === undefined) throw new RetikzPlotError('Field position requires a row instance');
  return readFieldPath(row, input.field);
};

/** 将位置输入映射为坐标角色值域空间中的数值；边界直接取 `scale.range` 端点，字段缺少 `row` 时抛出 `RetikzPlotError` */
export const mapPositionInput = (
  input: IRPlotPositionBinding,
  scale: PositionScale,
  row?: DataRecord,
): MappedRoleValue =>
  'edge' in input ? scale.range[input.edge === PositionEdge.Start ? 0 : 1] : scale.map(readPositionValue(input, row));
