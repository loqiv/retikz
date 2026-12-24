import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type {
  CoordinateFrame,
  InputMarkInstance,
  IntervalContext,
  MarkInstance,
  PlotFieldCollector,
} from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import {
  createFieldCollector,
  projectCellAnchor,
  projectIntervalCellGeometry,
  projectRoleAnchor,
} from '../../providers';
import type { IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import type { MarkOperationResolution, MarkResolveContext } from './types';

/** 返回内置图元对应的行为定义 */
const getMarkDefinition = (mark: IRPlotMark, context: MarkResolveContext): AnyMarkDefinition =>
  context.registry[mark.type];

/** 将已类型化的 Mark 与当前注册的行为定义配对 */
export const resolveMarkOperation = (mark: IRPlotMark, context: MarkResolveContext): MarkOperationResolution => {
  const definition = getMarkDefinition(mark, context);
  return { definition, operation: mark };
};

/** 通过已解析 mark definition 收集图元引用的源字段 */
export const collectMarkFields = (mark: IRPlotMark, fields: PlotFieldCollector, context: MarkResolveContext): void => {
  const { definition, operation } = resolveMarkOperation(mark, context);
  definition.collectFields?.(operation as never, fields);
};

/** 解析 datum 锚点所需的 mark capability，并复用 provider 提供的 cell / role 几何投影 */
export const resolveDatumAnchor = (
  mark: IRPlotMark,
  instance: Extract<MarkInstance, { kind: 'row' }>,
  frame: CoordinateFrame,
  context: MarkResolveContext,
  intervalContext?: IntervalContext,
): Position | null => {
  const { row } = instance;
  const { definition, operation } = resolveMarkOperation(mark, context);
  if (operation.type === PlotMark.Interval) {
    const geometry = projectIntervalCellGeometry(operation, row, frame, intervalContext);
    return geometry === null ? null : (geometry.anchor ?? geometry.position);
  }

  if (definition.buildCell !== undefined) {
    return projectCellAnchor(definition.buildCell(operation as never, instance, frame, intervalContext), frame);
  }

  const anchor = projectRoleAnchor(operation, row, frame);
  if (anchor === null || operation.type !== PlotMark.Point) return anchor;
  const dx = operation.properties?.dx ?? 0;
  const dy = operation.properties?.dy ?? 0;
  return dx === 0 && dy === 0 ? anchor : [anchor[0] + dx, anchor[1] + dy];
};

/** 按 Definition 声明的有效字段消费者确定实例来源 */
export const resolveMarkInstances = (
  resolution: MarkOperationResolution,
  rows: Array<DataRecord>,
): InputMarkInstance => {
  const fields = new Set<string>();
  resolution.definition.collectFields?.(resolution.operation as never, createFieldCollector(fields));
  if (fields.size > 0) return { kind: 'rows', rows };
  if ((resolution.operation.transforms?.length ?? 0) > 0)
    throw new RetikzPlotError('Mark-local transforms require an effective field consumer');
  return { kind: 'single' };
};

/** 在数据变换准备阶段解析实例来源，不提前读取结果行 */
export const isSingleMark = (mark: IRPlotMark, context: MarkResolveContext): boolean =>
  resolveMarkInstances(resolveMarkOperation(mark, context), []).kind === 'single';
