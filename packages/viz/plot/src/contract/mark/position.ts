import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import { RetikzPlotError } from '../../error';
import type { IRPlotIntervalBoundEncoding, IRPlotIntervalMark, IRPlotMark, IRPlotPositionBinding } from '../../schemas';
import { PlotMark } from '../../schemas';
import type { PositionScale } from '../scale';
import { linkStepTargets } from './link-step';

/** 区间图元单个坐标角色的显式 `[from, to]` 边界编码 */
export type IntervalExtentBound = Extract<IRPlotIntervalBoundEncoding, { from: IRPlotPositionBinding }>;

/** 读取图元在指定坐标角色上声明的单点位置输入 */
export const positionForRole = (mark: IRPlotMark, role: string): IRPlotPositionBinding | undefined =>
  mark.type === PlotMark.Link
    ? undefined
    : (mark.encodings?.position as Partial<Record<string, IRPlotPositionBinding>> | undefined)?.[role];

/** 读取区间图元在指定坐标角色上声明的显式 `[from, to]` 边界编码 */
export const intervalExtentBoundOf = (mark: IRPlotIntervalMark, role: string): IntervalExtentBound | undefined => {
  const bound = mark.encodings?.bounds?.[role as 'x' | 'y'];
  return bound !== undefined && 'from' in bound ? bound : undefined;
};

/** 读取区间图元在指定坐标角色上声明的分组子带字段 */
export const intervalGroupFieldOf = (mark: IRPlotIntervalMark, role: string): string | undefined => {
  const bound = mark.encodings?.bounds?.[role as 'x' | 'y'];
  return bound !== undefined && 'group' in bound ? bound.group : undefined;
};

/**
 * 从位置输入提取数据字段路径
 * @param input 位置输入（字段引用、常量值或坐标范围边界）
 * @returns 字段引用对应的字段路径；常量、边界或未定义输入返回 `undefined`
 */
export const positionField = (input: IRPlotPositionBinding | undefined): string | undefined =>
  input !== undefined && 'field' in input ? input.field : undefined;

/** 读取位置输入在数据空间中的原始值；字段引用缺少 `row` 时抛出 `RetikzPlotError` */
export const positionValue = (input: IRPlotPositionBinding | undefined, row?: DataRecord): unknown => {
  if (input === undefined || 'edge' in input) return undefined;
  if ('value' in input) return input.value;
  if (row === undefined) throw new RetikzPlotError('Field position requires a row instance');
  return readFieldPath(row, input.field);
};

/** 将位置输入映射为坐标角色输出空间中的数值；边界直接取 `scale.range()` 端点，字段缺少 `row` 时抛出 `RetikzPlotError` */
export const mapPositionInput = (
  input: IRPlotPositionBinding | undefined,
  scale: PositionScale,
  row?: DataRecord,
): number =>
  input !== undefined && 'edge' in input
    ? scale.range()[input.edge === 'start' ? 0 : 1]
    : scale.coordinate(positionValue(input, row));

/** 按图元几何结构枚举实际消费的全部非空位置输入记录 */
export const markPositionInputs = (mark: IRPlotMark): Array<Partial<Record<string, IRPlotPositionBinding>>> => {
  if (mark.type === PlotMark.Link) {
    if ('steps' in mark.encodings) {
      return mark.encodings.steps.flatMap(step =>
        linkStepTargets(step).flatMap(({ target }) => ('x' in target ? [target] : [])),
      );
    }
    const positions: Array<Partial<Record<string, IRPlotPositionBinding>>> = [];
    for (const endpoint of [mark.encodings.from, mark.encodings.to])
      if (!('mark' in endpoint)) positions.push(endpoint);
    return positions;
  }
  if (mark.type === PlotMark.Interval) {
    const positions: Array<Partial<Record<string, IRPlotPositionBinding>>> = [];
    const rawPosition = mark.encodings?.position;
    if (rawPosition !== undefined) {
      const position: Partial<Record<string, IRPlotPositionBinding>> = {};
      let hasPosition = false;
      for (const role of Object.keys(rawPosition)) {
        const input = positionForRole(mark, role);
        // 被显式 [from, to] 接管的轴上，position[role] 仅作为居中刻度标签，不参与该轴位置域与类型推导
        if (input === undefined || intervalExtentBoundOf(mark, role) !== undefined) continue;
        position[role] = input;
        hasPosition = true;
      }
      if (hasPosition) positions.push(position);
    }

    const bounds = mark.encodings?.bounds;
    if (bounds !== undefined) {
      for (const endpoint of ['from', 'to'] as const) {
        const endpointPosition: Partial<Record<string, IRPlotPositionBinding>> = {};
        let hasEndpoint = false;
        for (const role of Object.keys(bounds)) {
          const extent = intervalExtentBoundOf(mark, role);
          if (extent === undefined) continue;
          endpointPosition[role] = extent[endpoint];
          hasEndpoint = true;
        }
        if (hasEndpoint) positions.push(endpointPosition);
      }
    }
    return positions;
  }
  return mark.encodings.position === undefined ? [] : [mark.encodings.position];
};
