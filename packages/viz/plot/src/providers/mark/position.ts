import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';
import type { NumericRange } from '@retikz/math';

import type { MappedRoleValue, PositionScale } from '../../contract';
import { RetikzPlotError } from '../../error';
import type {
  IRPlotIntervalBoundEncoding,
  IRPlotIntervalMark,
  IRPlotMark,
  IRPlotPositionBinding,
  PositionFraction,
} from '../../schemas';
import { PlotMark, PositionFractionKeyword } from '../../schemas';
import { DimensionRole } from '../../shared';

const POSITION_FRACTION_RATIO: Readonly<Record<PositionFractionKeyword, number>> = {
  [PositionFractionKeyword.Start]: 0,
  [PositionFractionKeyword.Center]: 0.5,
  [PositionFractionKeyword.End]: 1,
};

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

/** 将范围归一化比例关键字或 `[0, 1]` 数值映射为 `scale.range` 内的目标值 */
export const mapPositionFraction = (fraction: PositionFraction, range: NumericRange): MappedRoleValue => {
  const [start, end] = range;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return NaN;
  const ratio = typeof fraction === 'number' ? fraction : POSITION_FRACTION_RATIO[fraction];
  if (ratio === 0) return start;
  if (ratio === 1) return end;
  return start + (end - start) * ratio;
};

/** 读取位置输入在数据空间中的原始值；字段引用缺少 `row` 时抛出 `RetikzPlotError` */
export const readPositionValue = (input: IRPlotPositionBinding, row?: DataRecord): unknown => {
  if ('fraction' in input) return undefined;
  if ('value' in input) return input.value;
  if (row === undefined) throw new RetikzPlotError('Field position requires a row instance');
  return readFieldPath(row, input.field);
};

/** 将位置输入映射为坐标角色值域空间中的数值；范围归一化比例按 `scale.range` 线性插值，字段缺少 `row` 时抛出 `RetikzPlotError` */
export const mapPositionInput = (
  input: IRPlotPositionBinding,
  scale: PositionScale,
  row?: DataRecord,
): MappedRoleValue =>
  'fraction' in input ? mapPositionFraction(input.fraction, scale.range) : scale.map(readPositionValue(input, row));
