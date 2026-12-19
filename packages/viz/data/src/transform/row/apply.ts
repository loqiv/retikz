import type { DataComputation, DataRecord } from '../../_shared';
import { computeDataValue, runDataComputation } from '../../_shared';
import { sortRowsByField } from '../../order';
import type { DataTransformContext } from '../contract';
import type { GroupComputation } from '../shared';
import { groupRowsByFields, synchronousGroupComputation } from '../shared';
import type { IRDataSelectTransform, IRDataSortTransform } from './schema';

/** `sort` 变换实现：按分组字段逐层分组，每组内按目标字段稳定排序，等值行保持原输入顺序 */
export const applySort = (rows: Array<DataRecord>, operation: IRDataSortTransform): Array<DataRecord> =>
  groupRowsByFields(rows, operation.params.groupBy).flatMap(group =>
    sortRowsByField(group.rows, operation.params.field, operation.params.order),
  );

/** 同步与异步共用的 `select` 生成器：按 `groupBy` 分组并输出选择器命中的原始行 */
export function* computeSelect(
  rows: Array<DataRecord>,
  operation: IRDataSelectTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const selections = yield* computeDataValue(() => computation.select(group.rows, operation.params.selector));
    output.push(
      ...selections.map(selection => ({
        ...selection.row,
        ...(operation.params.rankAs !== undefined && selection.rank !== undefined
          ? { [operation.params.rankAs]: selection.rank }
          : {}),
      })),
    );
  }

  return output;
}

/** 同步执行分组行选择，复制所选行并按需写入排名字段 */
export const applySelect = (
  rows: Array<DataRecord>,
  operation: IRDataSelectTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeSelect(rows, operation, context, synchronousGroupComputation(context)));
