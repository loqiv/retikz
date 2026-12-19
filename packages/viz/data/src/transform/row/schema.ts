import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { strictObject, enum as zodEnum } from 'zod';

import { SelectorOperationSchema } from '../../operators/selector';
import { DataSortOrder } from '../../order';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema } from '../shared';

/** 校验各组内按单字段及指定方向稳定排序的数据变换 */
export const SortParamsSchema = strictObject({
  groupBy: GroupBySchema,
  field: NonBlankStringSchema.describe('Sort field'),
  order: zodEnum(DataSortOrder).optional().describe('Sort direction; default ascending'),
}).describe(
  'Stably sort rows within each group by one field; groups follow field hierarchy and first-seen order at each level',
);

/** SortTransformSchema 的完整变换操作契约 */
export const SortTransformSchema = createTransformSchema(BuiltinDataTransform.Sort, SortParamsSchema).describe(
  'SortTransform operation',
);

/** 校验按组选择代表行并可选输出一基排名的操作 */
export const SelectParamsSchema = strictObject({
  groupBy: GroupBySchema,
  selector: SelectorOperationSchema.describe('Built-in or registered rule selecting rows within each group'),
  rankAs: NonBlankStringSchema.optional().describe('Write the one-based rank on selected rows only'),
}).describe('Emit only the selected rows. Set groupBy to the fields defining each independent selection group.');

/** SelectTransformSchema 的完整变换操作契约 */
export const SelectTransformSchema = createTransformSchema(BuiltinDataTransform.Select, SelectParamsSchema).describe(
  'Keep only representative rows. groupBy defines independent selections; without it the selector runs once across the entire dataset.',
);

/** 排序变换（稳定排序，保行数） */
export type IRDataSortTransform = ZodInfer<typeof SortTransformSchema>;

/** 选择变换（选择代表原始行，可能改行数） */
export type IRDataSelectTransform = ZodInfer<typeof SelectTransformSchema>;
