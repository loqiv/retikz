import type { DataRecord, DataView } from '@retikz/data';

import type { InputMarkInstance } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { AnyMarkDefinition } from '../../providers';
import type { IRPlotMark, PlotMark } from '../../schemas';
import { collectMarkFields, createFieldCollector } from './fields';

/** 单个图元及其当前可见数据行的 lowering 视图 */
export type MarkDataView = {
  /** Source marks 数组中的稳定序号 */
  markIndex: number;
  /** 当前 scope 消费的 mark operation */
  mark: IRPlotMark;
  /** 当前作用域的完整数据行与字段模型 */
  dataView: DataView;
};

/** 图元领域解析器使用的内置行为定义表上下文 */
export type MarkResolveContext = {
  /** provider 层的内置图元行为定义 */
  registry: Readonly<Record<PlotMark, AnyMarkDefinition>>;
};

/** 已与行为定义配对的图元操作 */
export type MarkOperationResolution = {
  /** 与 operation type 对应的 lowering definition */
  definition: AnyMarkDefinition;
  /** 已类型化的 JSON 图元操作 */
  operation: IRPlotMark;
};

/** 将已类型化的 Mark 与当前注册的行为定义配对 */
export const resolveMarkOperation = (mark: IRPlotMark, context: MarkResolveContext): MarkOperationResolution => ({
  definition: context.registry[mark.type],
  operation: mark,
});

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
