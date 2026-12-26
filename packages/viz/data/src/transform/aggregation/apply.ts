import type { DataRecord } from '../../_shared';
import { readFieldPath } from '../../model';
import { resolveReducerComputation } from '../../operators/reducer';
import { resolveSelectorComputation } from '../../operators/selector';
import type { DataTransformContext } from '../contract';
import { assertReducerMetrics, groupRowsByFields } from '../shared';
import type { IRDataAnnotateTransform, IRDataSummarizeTransform } from './schema';

/** 同步执行分组归约，为每组生成聚合结果行 */
export const applySummarize = (
  rows: Array<DataRecord>,
  operation: IRDataSummarizeTransform,
  context: DataTransformContext,
): Array<DataRecord> => {
  const groups = groupRowsByFields(rows, operation.params.groupBy);
  if (groups.length === 0) return [];

  assertReducerMetrics(operation.params.metrics, context, {
    reservedFields: new Set(operation.params.groupBy ?? []),
    reservedLabel: 'a groupBy field',
  });
  const reducers = operation.params.metrics.map(metric => resolveReducerComputation(metric, context));
  const output: Array<DataRecord> = [];

  for (const group of groups) {
    const record: DataRecord = { ...group.values };
    for (const reduce of reducers) Object.assign(record, reduce(group.rows));
    output.push(context.groupProvenance(record, group.rows));
  }

  return output;
};

/** 同步计算分组统计与选择结果，并回填到组内每行的副本 */
export const applyAnnotate = (
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
): Array<DataRecord> => {
  const groups = groupRowsByFields(rows, operation.params.groupBy);
  if (groups.length === 0) return [];

  const metrics = operation.params.metrics ?? [];
  const selectors = operation.params.selectors ?? [];
  assertReducerMetrics(metrics, context, {
    reservedFields: new Set(selectors.map(selector => selector.as)),
    reservedLabel: 'an annotate selector output field',
  });
  const reducers = metrics.map(metric => resolveReducerComputation(metric, context));
  const compiledSelectors = selectors.map(annotation => ({
    as: annotation.as,
    field:
      'by' in annotation.selector && typeof annotation.selector.by === 'string' ? annotation.selector.by : undefined,
    select: resolveSelectorComputation(annotation.selector, context),
  }));
  const output: Array<DataRecord> = [];

  for (const group of groups) {
    const metricFields: DataRecord = {};
    for (const reduce of reducers) Object.assign(metricFields, reduce(group.rows));

    const selectorFields: DataRecord = {};
    for (const { as, field, select } of compiledSelectors) {
      const selection = select(group.rows).at(0);
      if (selection === undefined) selectorFields[as] = undefined;
      else selectorFields[as] = field === undefined ? selection.rank : readFieldPath(selection.row, field);
    }

    for (const row of group.rows) output.push({ ...row, ...metricFields, ...selectorFields });
  }

  return output;
};
