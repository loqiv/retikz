import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { strictObject, enum as zodEnum } from 'zod';

import { SelectorOperationSchema } from '../../operators/selector';
import { DataSortOrder } from '../../order';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema } from '../shared';

/** 行排序变换参数 */
export const SortParamsSchema = strictObject({
  groupBy: GroupBySchema,
  field: NonBlankStringSchema.describe('Sort field'),
  order: zodEnum(DataSortOrder).optional().describe('Sort direction; default ascending'),
}).describe(
  'Stably sort rows within each group by one field; groups follow field hierarchy and first-seen order at each level',
);

/** 行排序变换配置 */
export const SortTransformSchema = createTransformSchema(BuiltinDataTransform.Sort, SortParamsSchema).describe(
  'SortTransform operation',
);

/** 行选择变换参数 */
export const SelectParamsSchema = strictObject({
  groupBy: GroupBySchema,
  selector: SelectorOperationSchema.describe('Built-in or registered rule selecting rows within each group'),
  rankAs: NonBlankStringSchema.optional().describe('Write the one-based rank on selected rows only'),
}).describe('Emit only the selected rows. Set groupBy to the fields defining each independent selection group.');

/** 行选择变换配置 */
export const SelectTransformSchema = createTransformSchema(BuiltinDataTransform.Select, SelectParamsSchema).describe(
  'Keep only representative rows. groupBy defines independent selections; without it the selector runs once across the entire dataset.',
);

/** 排序变换（稳定排序，保行数） */
export type IRDataSortTransform = ZodInfer<typeof SortTransformSchema>;

/** 选择变换（选择代表原始行，可能改行数） */
export type IRDataSelectTransform = ZodInfer<typeof SelectTransformSchema>;
