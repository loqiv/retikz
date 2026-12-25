import type { DataRecord } from '@retikz/data';

import type { InputMarkInstance } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotMark } from '../../schemas';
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
