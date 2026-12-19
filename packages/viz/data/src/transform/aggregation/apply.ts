import type { DataComputation, DataRecord } from '../../_shared';
import { computeDataValue, runDataComputation } from '../../_shared';
import { readFieldPath } from '../../model';
import type { IRDataReducerOperation } from '../../operators/reducer';
import type { DataTransformContext } from '../contract';
import type { GroupComputation } from '../shared';
import { assertReducerMetrics, groupRowsByFields, synchronousGroupComputation } from '../shared';
import type { IRDataAnnotateSelector, IRDataAnnotateTransform, IRDataSummarizeTransform } from './schema';

/** 对同一分组依次执行多个归约指标，并将各指标输出字段合并为一个记录片段 */
function* computeReducerMetrics(
  rows: Array<DataRecord>,
  metrics: ReadonlyArray<IRDataReducerOperation>,
  context: DataTransformContext,
  computation: GroupComputation = synchronousGroupComputation(context),
): DataComputation<DataRecord> {
  const out: DataRecord = {};

  for (const metric of metrics) Object.assign(out, yield* computeDataValue(() => computation.reduce(rows, metric)));

  return out;
}

/** 读取标注选择器对应的回填值字段；`first`、`last`、`nth` 等无 `by` 字段的选择器返回 `undefined`（改为回填排名） */
const selectorValueFieldOf = (selector: IRDataAnnotateSelector['selector']): string | undefined => {
  if (!('by' in selector)) return undefined;
  const field = selector.by;
  return typeof field === 'string' ? field : undefined;
};

/** 执行 `annotate` 的全部单行选择器，产出待广播到组内每一行的字段片段 */
function* computeSelectorAnnotations(
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<DataRecord> {
  const out: DataRecord = {};

  for (const annotation of operation.params.selectors ?? []) {
    const selections = yield* computeDataValue(() => computation.select(rows, annotation.selector));
    if (selections.length === 0) continue;

    const selection = selections[0];
    const field = selectorValueFieldOf(annotation.selector);
    out[annotation.as] = field === undefined ? selection.rank : readFieldPath(selection.row, field);
  }

  return out;
}

/** 同步与异步共用的 `summarize` 生成器：按 `groupBy` 分组并执行归约指标，每组输出一行 */
export function* computeSummarize(
  rows: Array<DataRecord>,
  operation: IRDataSummarizeTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];
  let validated = false;

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    if (!validated) {
      assertReducerMetrics(operation.params.metrics, context, {
        reservedFields: new Set(operation.params.groupBy ?? []),
        reservedLabel: 'a groupBy field',
      });
      validated = true;
    }
    output.push(
      context.groupProvenance(
        {
          ...group.values,
          ...(yield* computeReducerMetrics(group.rows, operation.params.metrics, context, computation)),
        },
        group.rows,
      ),
    );
  }

  return output;
}

/** 同步执行分组归约，为每组生成聚合结果行 */
export const applySummarize = (
  rows: Array<DataRecord>,
  operation: IRDataSummarizeTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeSummarize(rows, operation, context, synchronousGroupComputation(context)));

/** 同步与异步共用的 `annotate` 生成器：按 `groupBy` 分组，把指标与代表行结果回填到组内每一行 */
export function* computeAnnotate(
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];
  let validated = false;

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    if (!validated) {
      assertReducerMetrics(operation.params.metrics ?? [], context, {
        reservedFields: new Set((operation.params.selectors ?? []).map(selector => selector.as)),
        reservedLabel: 'an annotate selector output field',
      });
      validated = true;
    }
    const metricFields =
      operation.params.metrics === undefined
        ? {}
        : yield* computeReducerMetrics(group.rows, operation.params.metrics, context, computation);
    const selectorFields =
      operation.params.selectors === undefined
        ? {}
        : yield* computeSelectorAnnotations(group.rows, operation, context, computation);
    output.push(...group.rows.map(row => ({ ...row, ...metricFields, ...selectorFields })));
  }

  return output;
}

/** 同步计算分组统计与选择结果，并回填到组内每行的副本 */
export const applyAnnotate = (
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeAnnotate(rows, operation, context, synchronousGroupComputation(context)));
