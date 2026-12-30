import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, discriminatedUnion, literal, strictObject, union } from 'zod';

import { ReducerMetricsSchema, reducerOutputFieldsOf } from '../../operators/reducer';
import { BUILTIN_SELECTOR_OPERATION_SCHEMAS, DataSelectorTiePolicy } from '../../operators/selector';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema, refineMetricGroupFields } from '../shared';

/** 分组汇总变换参数 */
export const SummarizeParamsSchema = strictObject({
  groupBy: GroupBySchema,
  metrics: ReducerMetricsSchema.describe('Reducer metrics'),
})
  .superRefine((operation, ctx) => {
    refineMetricGroupFields(operation.metrics, new Set(operation.groupBy), ctx);
  })
  .describe('Group rows into metric rows');

/** 分组汇总变换配置 */
export const SummarizeTransformSchema = createTransformSchema(
  BuiltinDataTransform.Summarize,
  SummarizeParamsSchema,
).describe('SummarizeTransform operation');

/** 标注单行选择平局策略 */
const AnnotateSelectorTieSchema = union([literal(DataSelectorTiePolicy.First), literal(DataSelectorTiePolicy.Last)])
  .optional()
  .describe('Single-row tie-breaking strategy; default first');

/** 标注单行选择操作 */
const AnnotateSelectorOperationSchema = discriminatedUnion('kind', [
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Min.extend({ tie: AnnotateSelectorTieSchema }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Max.extend({ tie: AnnotateSelectorTieSchema }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.First,
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Last,
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Top.extend({
    n: literal(1).describe('Selected row count; fixed to one for annotation'),
    tie: AnnotateSelectorTieSchema,
  }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Bottom.extend({
    n: literal(1).describe('Selected row count; fixed to one for annotation'),
    tie: AnnotateSelectorTieSchema,
  }),
  BUILTIN_SELECTOR_OPERATION_SCHEMAS.Nth,
]).describe('Built-in selector operation guaranteed to select at most one row');

/** 标注单行选择器配置 */
export const AnnotateSelectorSchema = strictObject({
  selector: AnnotateSelectorOperationSchema.describe('Single-row selector'),
  as: NonBlankStringSchema.describe(
    'Write the selected by-field value or the one-based rank for first, last and nth to each row. An empty selection overwrites this column with undefined.',
  ),
}).describe('Single-row selector annotation');

/** 分组标注变换参数 */
export const AnnotateParamsSchema = strictObject({
  groupBy: GroupBySchema,
  metrics: ReducerMetricsSchema.optional().describe('Reducer metrics'),
  selectors: array(AnnotateSelectorSchema).min(1).optional().describe('Single-row selector annotations'),
})
  .superRefine((operation, ctx) => {
    if (operation.metrics === undefined && operation.selectors === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'annotate transform requires metrics or selectors',
      });
    }

    const outputFields = new Set<string>();
    for (const metric of operation.metrics ?? []) {
      for (const { field } of reducerOutputFieldsOf(metric)) outputFields.add(field);
    }
    operation.selectors?.forEach((selector, selectorIndex) => {
      if (outputFields.has(selector.as)) {
        ctx.addIssue({
          code: 'custom',
          path: ['selectors', selectorIndex, 'as'],
          message: `duplicate annotate output field "${selector.as}"`,
        });
      }

      outputFields.add(selector.as);
    });
  })
  .describe(
    'Preserve input rows. Each group receives its own metrics or the value or rank of its selected representative.',
  );

/** 分组标注变换配置 */
export const AnnotateTransformSchema = createTransformSchema(
  BuiltinDataTransform.Annotate,
  AnnotateParamsSchema,
).describe(
  'Keep every input row and broadcast group metrics or a single representative’s value or rank to every row of that group.',
);

/** 汇总变换（分组统计，改行数） */
export type IRDataSummarizeTransform = ZodInfer<typeof SummarizeTransformSchema>;

/** annotate 单行 selector 配置（至多一个代表行的回填规则） */
export type IRDataAnnotateSelector = ZodInfer<typeof AnnotateSelectorSchema>;

/** 标注变换（统计回填，保行数） */
export type IRDataAnnotateTransform = ZodInfer<typeof AnnotateTransformSchema>;
