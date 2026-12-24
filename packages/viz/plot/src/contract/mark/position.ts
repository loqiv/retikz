import { getPathStepSlots } from '@retikz/core';
import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import { RetikzPlotError } from '../../error';
import type { IRPlotIntervalBoundEncoding, IRPlotIntervalMark, IRPlotMark, IRPlotPositionBinding } from '../../schemas';
import { PlotMark, PositionEdge } from '../../schemas';
import { DimensionRole } from '../coordinate';
import type { PositionScale } from '../scale';

const INTERVAL_ROLES = [DimensionRole.X, DimensionRole.Y] as const;

/** 区间图元单个坐标角色的显式 `[from, to]` 边界编码 */
export type IntervalExtentBound = Extract<IRPlotIntervalBoundEncoding, { from: IRPlotPositionBinding }>;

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

/** 将位置输入映射为坐标角色输出空间中的数值；边界直接取 `scale.range()` 端点，字段缺少 `row` 时抛出 `RetikzPlotError` */
export const mapPositionInput = (input: IRPlotPositionBinding, scale: PositionScale, row?: DataRecord): number =>
  'edge' in input
    ? scale.range()[input.edge === PositionEdge.Start ? 0 : 1]
    : scale.coordinate(readPositionValue(input, row));

/** 按图元几何结构枚举实际消费的全部非空位置输入记录 */
export const collectMarkPositionInputs = (
  mark: IRPlotMark,
): Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> => {
  switch (mark.type) {
    case PlotMark.Link: {
      const positions: Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> = [];
      if ('steps' in mark.encodings) {
        for (const step of mark.encodings.steps) {
          for (const { value } of getPathStepSlots(step)) {
            if ('x' in value) positions.push(value);
          }
        }
        return positions;
      }
      for (const endpoint of [mark.encodings.from, mark.encodings.to]) {
        if (!('mark' in endpoint)) positions.push(endpoint);
      }
      return positions;
    }
    case PlotMark.Interval: {
      const positions: Array<Partial<Record<DimensionRole, IRPlotPositionBinding>>> = [];
      if (mark.encodings?.position !== undefined) {
        const position: Partial<Record<DimensionRole, IRPlotPositionBinding>> = {};
        let hasPosition = false;
        for (const role of INTERVAL_ROLES) {
          const input = mark.encodings.position[role];
          // 被显式 [from, to] 接管的轴上，position[role] 仅作为居中刻度标签，不参与该轴位置域与类型推导
          if (input === undefined || getIntervalExtentBound(mark, role) !== undefined) continue;
          position[role] = input;
          hasPosition = true;
        }
        if (hasPosition) positions.push(position);
      }

      if (mark.encodings?.bounds !== undefined) {
        for (const endpoint of ['from', 'to'] as const) {
          const endpointPosition: Partial<Record<DimensionRole, IRPlotPositionBinding>> = {};
          let hasEndpoint = false;
          for (const role of INTERVAL_ROLES) {
            const extent = getIntervalExtentBound(mark, role);
            if (extent === undefined) continue;
            endpointPosition[role] = extent[endpoint];
            hasEndpoint = true;
          }
          if (hasEndpoint) positions.push(endpointPosition);
        }
      }
      return positions;
    }
    default:
      return mark.encodings.position === undefined ? [] : [mark.encodings.position];
  }
};
