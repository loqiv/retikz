import type { DataRecord } from '../../_shared';
import { resolveSelectorComputation } from '../../operators/selector';
import { sortRowsByField } from '../../order';
import type { DataTransformContext } from '../contract';
import { groupRowsByFields } from '../shared';
import type { IRDataSelectTransform, IRDataSortTransform } from './schema';

/** `sort` 变换实现：按分组字段逐层分组，每组内按目标字段稳定排序，等值行保持原输入顺序 */
export const applySort = (rows: Array<DataRecord>, operation: IRDataSortTransform): Array<DataRecord> =>
  groupRowsByFields(rows, operation.params.groupBy).flatMap(group =>
    sortRowsByField(group.rows, operation.params.field, operation.params.order),
  );

/** 同步执行分组行选择，复制所选行并按需写入排名字段 */
export const applySelect = (
  rows: Array<DataRecord>,
  operation: IRDataSelectTransform,
  context: DataTransformContext,
): Array<DataRecord> => {
  const groups = groupRowsByFields(rows, operation.params.groupBy);
  if (groups.length === 0) return [];

  const select = resolveSelectorComputation(operation.params.selector, context);
  const output: Array<DataRecord> = [];

  for (const group of groups) {
    for (const selection of select(group.rows)) {
      output.push({
        ...selection.row,
        ...(operation.params.rankAs !== undefined && selection.rank !== undefined
          ? { [operation.params.rankAs]: selection.rank }
          : {}),
      });
    }
  }

  return output;
};
