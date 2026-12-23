import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import { RetikzPlotError } from '../error';
import type { IRPlotIntervalBoundEncoding, IRPlotIntervalMark, IRPlotMark, IRPlotPositionBinding } from '../schemas';
import { pathStepTargets } from './path-step';
import type { PositionScale } from './scale';

/** 区间图元单个坐标角色的显式 `[from, to]` 边界编码 */
export type IntervalExtentBound = Extract<IRPlotIntervalBoundEncoding, { from: IRPlotPositionBinding }>;

/**
 * 读取图元在指定坐标角色上声明的单点位置输入
 * @param mark 图元声明
 * @param role 目标位置角色名
 * @returns 该角色的位置输入；未声明时返回 `undefined`
 */
export const positionForRole = (mark: IRPlotMark, role: string): IRPlotPositionBinding | undefined =>
  (mark.encodings?.position as Partial<Record<string, IRPlotPositionBinding>> | undefined)?.[role];

/**
 * 读取区间图元在指定坐标角色上声明的显式 `[from, to]` 边界编码
 * @param mark 区间图元声明
 * @param role 目标位置角色名
 * @returns 显式起止边界对象；未配置或配置为分组子带时返回 `undefined`
 */
export const intervalExtentBoundOf = (mark: IRPlotIntervalMark, role: string): IntervalExtentBound | undefined => {
  const bound = mark.encodings?.bounds?.[role as 'x' | 'y'];
  return bound !== undefined && 'from' in bound ? bound : undefined;
};

/**
 * 读取区间图元在指定坐标角色上声明的分组子带字段
 * @param mark 区间图元声明
 * @param role 目标位置角色名
 * @returns 分组字段名；未配置或配置为显式起止边界时返回 `undefined`
 */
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

/**
 * 读取位置输入在数据空间中的原始值；坐标范围边界无数据值并返回 `undefined`
 * @param input 位置输入
 * @param row 当前数据行；当 `input` 为字段引用时必填
 * @returns 常量值或从数据行解析出的字段值；未定义或边界输入返回 `undefined`
 * @throws {RetikzPlotError} 当 `input` 为字段引用但未传入 `row` 时抛出
 */
export const positionValue = (input: IRPlotPositionBinding | undefined, row?: DataRecord): unknown => {
  if (input === undefined || 'edge' in input) return undefined;
  if ('value' in input) return input.value;
  if (row === undefined) throw new RetikzPlotError('Field position requires a row instance');
  return readFieldPath(row, input.field);
};

/**
 * 将位置输入映射为坐标角色输出空间中的数值
 * @description 坐标范围边界直接取 `scale.range()` 的起点或终点；字段与常量经比例尺映射
 * @param input 位置输入
 * @param scale 对应坐标角色的有效位置比例尺
 * @param row 当前数据行；字段引用时必填
 * @returns 映射后的角色坐标数值；输入无效时可能为 `NaN`
 */
export const mapPositionInput = (
  input: IRPlotPositionBinding | undefined,
  scale: PositionScale,
  row?: DataRecord,
): number =>
  input !== undefined && 'edge' in input
    ? scale.range()[input.edge === 'start' ? 0 : 1]
    : scale.coordinate(positionValue(input, row));

/**
 * 按图元几何结构枚举实际消费的全部位置输入记录
 * @param mark 待检查的图元声明
 * @returns 按角色键组织的非空位置输入对象列表
 */
export const markPositionInputs = (mark: IRPlotMark): Array<Partial<Record<string, IRPlotPositionBinding>>> => {
  if (mark.type === 'path' && mark.encodings.steps !== undefined) {
    return mark.encodings.steps.flatMap(step =>
      pathStepTargets(step).flatMap(({ target }) => ('x' in target ? [target] : [])),
    );
  }
  if (mark.type === 'path' && mark.encodings.from !== undefined) {
    const positions: Array<Partial<Record<string, IRPlotPositionBinding>>> = [];
    for (const endpoint of [mark.encodings.from, mark.encodings.to])
      if (!('mark' in endpoint)) positions.push(endpoint);
    return positions;
  }
  if (mark.type === 'interval') {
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
