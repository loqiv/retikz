import { FieldMeasurementType } from '../../model';
import { defineDataTransform, defineDataTransformImplementation } from '../contract';
import {
  plannedReducerFields,
  plannedReducerOutputs,
  plannedSelectorFields,
  resolvePlannedReducer,
  resolvePlannedSelector,
} from '../operators';
import { assertReducerMetrics } from '../shared';
import { applyAnnotate, applySummarize } from './apply';
import { AnnotateParamsSchema, SummarizeParamsSchema } from './schema';

/** `summarize` 变换语义定义：校验归约指标不与分组字段重名，并将输出模型替换为分组键加指标字段 */
export const summarizeTransformDefinition = defineDataTransform({
  kind: 'summarize',
  paramsSchema: SummarizeParamsSchema,
  assert: (operation, context) =>
    assertReducerMetrics(operation.params.metrics, context, {
      reservedFields: new Set(operation.params.groupBy ?? []),
      reservedLabel: 'a groupBy field',
    }),
  operators: (operation, context) => operation.params.metrics.map(metric => resolvePlannedReducer(metric, context)),
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...operation.params.metrics.flatMap(metric => plannedReducerFields(metric, context)),
  ],
  outputModel: (operation, context) => {
    const outputs = operation.params.metrics.flatMap(metric => plannedReducerOutputs(metric, context));
    return {
      kind: 'replace',
      fields: [
        ...(operation.params.groupBy ?? []).map(field => ({ field, type: { from: field } as const })),
        ...outputs,
      ],
    };
  },
});

/** `summarize` 变换内置实现：按组聚合统计指标，每组输出一行 */
export const summarizeTransformImplementation = defineDataTransformImplementation({
  definition: summarizeTransformDefinition,
  apply: (rows, operation, context) => applySummarize(rows, operation, context),
});

/** `annotate` 变换语义定义：校验指标与选择器输出字段不冲突，保留原模型并追加全部回填字段 */
export const annotateTransformDefinition = defineDataTransform({
  kind: 'annotate',
  paramsSchema: AnnotateParamsSchema,
  assert: (operation, context) =>
    assertReducerMetrics(operation.params.metrics ?? [], context, {
      reservedFields: new Set((operation.params.selectors ?? []).map(selector => selector.as)),
      reservedLabel: 'an annotate selector output field',
    }),
  operators: (operation, context) => [
    ...(operation.params.metrics ?? []).map(metric => resolvePlannedReducer(metric, context)),
    ...(operation.params.selectors ?? []).map(annotation => resolvePlannedSelector(annotation.selector, context)),
  ],
  inputFields: (operation, context) => [
    ...(operation.params.groupBy ?? []),
    ...(operation.params.metrics ?? []).flatMap(metric => plannedReducerFields(metric, context)),
    ...(operation.params.selectors ?? []).flatMap(selector => plannedSelectorFields(selector.selector, context)),
  ],
  outputModel: (operation, context) => ({
    kind: 'preserve',
    outputs: [
      ...(operation.params.metrics ?? []).flatMap(metric => plannedReducerOutputs(metric, context)),
      ...(operation.params.selectors ?? []).map(annotation => {
        const selector = annotation.selector;
        return {
          field: annotation.as,
          type: 'by' in selector ? ({ from: selector.by } as const) : FieldMeasurementType.Continuous,
        };
      }),
    ],
  }),
});

/** `annotate` 变换内置实现：将分组统计与代表行结果回填到组内每一行 */
export const annotateTransformImplementation = defineDataTransformImplementation({
  definition: annotateTransformDefinition,
  apply: (rows, operation, context) => applyAnnotate(rows, operation, context),
});
