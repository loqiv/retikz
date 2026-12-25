import type { DataRecord } from '@retikz/data';
import type { Position } from '@retikz/math';

import type { CoordinateFrame, InputMarkInstance, IntervalContext, MarkInstance } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import { projectIntervalCellGeometry, projectRoleAnchor } from '../../providers';
import type { IRPlotMark } from '../../schemas';
import { PlotMark } from '../../schemas';
import type { CoordinateProjectionBinding } from '../coordinate';
import { collectMarkFields, createFieldCollector } from './fields';
import type { MarkOperationResolution, MarkResolveContext } from './types';

/** 返回内置图元对应的行为定义 */
const getMarkDefinition = (mark: IRPlotMark, context: MarkResolveContext): AnyMarkDefinition =>
  context.registry[mark.type];

/** 将已类型化的 Mark 与当前注册的行为定义配对 */
export const resolveMarkOperation = (mark: IRPlotMark, context: MarkResolveContext): MarkOperationResolution => {
  const definition = getMarkDefinition(mark, context);
  return { definition, operation: mark };
};

/** 解析 datum 锚点所需的 mark capability，并复用 provider 提供的 cell / role 几何投影 */
export const resolveDatumAnchor = (
  mark: IRPlotMark,
  instance: Extract<MarkInstance, { kind: 'row' }>,
  frame: CoordinateFrame,
  context: MarkResolveContext,
  intervalContext?: IntervalContext,
  projection?: CoordinateProjectionBinding,
): Position | null => {
  const { row } = instance;
  const { operation } = resolveMarkOperation(mark, context);
  if (operation.type === PlotMark.Interval) {
    const geometry = projectIntervalCellGeometry(
      operation,
      row,
      frame,
      intervalContext,
      projection === undefined
        ? undefined
        : {
            parseCell: projection.parseCell,
            cellProjectionChannels: projection.cellProjectionChannels,
          },
    );
    return geometry === null ? null : (geometry.anchor ?? geometry.position);
  }

  const anchor = projectRoleAnchor(operation, row, frame);
  if (anchor === null || operation.type !== PlotMark.Point) return anchor;
  const dx = operation.properties?.dx ?? 0;
  const dy = operation.properties?.dy ?? 0;
  return dx === 0 && dy === 0 ? anchor : [anchor[0] + dx, anchor[1] + dy];
};

/** 按图元有效字段消费者确定实例来源 */
export const resolveMarkInstances = (mark: IRPlotMark, rows: Array<DataRecord>): InputMarkInstance => {
  const fields = new Set<string>();
  collectMarkFields(mark, createFieldCollector(fields));
  if (fields.size > 0) return { kind: 'rows', rows };
  if ((mark.transforms?.length ?? 0) > 0)
    throw new RetikzPlotError('Mark-local transforms require an effective field consumer');
  return { kind: 'single' };
};

/** 在数据变换准备阶段解析实例来源，不提前读取结果行 */
export const isSingleMark = (mark: IRPlotMark): boolean => resolveMarkInstances(mark, []).kind === 'single';
