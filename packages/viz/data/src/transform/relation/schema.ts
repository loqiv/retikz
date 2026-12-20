import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, literal, record, strictObject, string, union } from 'zod';

import { SelectorOperationSchema } from '../../operators/selector';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema } from '../shared';

/** 配对度量操作类型 */
export const PairMeasureOperationKind = {
  /** 计算目标值与源值的数值差 */
  Difference: 'difference',
} as const;

/** 配对度量操作类型取值 */
export type PairMeasureOperationKind = ValueOf<typeof PairMeasureOperationKind>;

/** 从选中端点行映射字段的配置 */
export const EndpointProjectionSchema = strictObject({
  selector: SelectorOperationSchema.describe('Selector choosing the endpoint source row'),
  fields: record(NonBlankStringSchema, NonBlankStringSchema)
    .refine(fields => Object.keys(fields).length > 0, { message: 'endpoint fields must not be empty' })
    .describe(
      'Map a field suffix to an input column. The endpoint prefix is added and the first suffix letter is capitalized: x gives sourceX or targetX.',
    ),
}).describe('Relation endpoint projection: selects one row per group and maps source fields to endpoint output fields');

/** 从选中的两端行派生差值与文本字段的子算子配置 */
export const PairMeasureOperationSchema = union([
  strictObject({
    kind: literal(PairMeasureOperationKind.Difference).describe(
      'Pair measure discriminator: compute target minus source for one numeric field',
    ),
    field: NonBlankStringSchema.describe('Numeric field read from the selected source and target rows'),
    as: NonBlankStringSchema.describe('Output field for the numeric difference'),
    labelAs: NonBlankStringSchema.optional().describe(
      'Optional output field for stringified label text derived from the difference',
    ),
    labelPrefix: string().optional().describe('Optional prefix for non-negative label text, commonly "+"'),
  }).describe('Difference pair measure operation'),
]).describe('Pair measure operation computed from selected source and target rows');

/** 按组选择 source / target 并生成配对结果行的变换配置 */
export const RelateParamsSchema = strictObject({
  groupBy: GroupBySchema,
  source: EndpointProjectionSchema.describe('Source endpoint selector and field projection'),
  target: EndpointProjectionSchema.describe('Target endpoint selector and field projection'),
  measures: array(PairMeasureOperationSchema)
    .min(1)
    .optional()
    .describe('Optional pair measures derived from selected source and target rows'),
}).describe(
  'Relate transform: select source and target rows per group and emit relation rows with projected endpoint fields',
);

/** RelateTransformSchema 的完整变换操作契约 */
export const RelateTransformSchema = createTransformSchema(BuiltinDataTransform.Relate, RelateParamsSchema).describe(
  'RelateTransform operation',
);

/** relate 端点投影（每组选择 source / target 行并映射字段） */
export type IRDataEndpointProjection = ZodInfer<typeof EndpointProjectionSchema>;

/** 配对度量（从 source / target 行派生差值等字段） */
export type IRDataPairMeasureOperation = ZodInfer<typeof PairMeasureOperationSchema>;

/** 关系变换（从数据动态派生 relation rows） */
export type IRDataRelateTransform = ZodInfer<typeof RelateTransformSchema>;
