import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { number, strictObject, tuple } from 'zod';

import { DataRegressionMethodSchema } from '../../operators/regression';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema, refineSampleOutputs } from '../shared';

/** 按组拟合并生成预测采样行的变换配置 */
export const SmoothParamsSchema = strictObject({
  x: NonBlankStringSchema.describe('Continuous source field used as the independent x value'),
  y: NonBlankStringSchema.describe('Continuous source field used as the dependent y value'),
  groupBy: GroupBySchema,
  method: DataRegressionMethodSchema.optional().describe(
    'Smooth method; default ordinary least-squares linear regression',
  ),
  sampleCount: number()
    .int()
    .min(2)
    .optional()
    .describe('Number of evenly spaced trend samples emitted for each group; default 64'),
  extent: tuple([number(), number()])
    .optional()
    .describe('Optional trend sampling extent [min, max]; omitted means the observed finite x range'),
  xAs: NonBlankStringSchema.describe('Output field receiving each trend sample x position'),
  yAs: NonBlankStringSchema.describe('Output field receiving each predicted y value'),
})
  .superRefine(refineSampleOutputs)
  .describe('Smooth transform: sample regression trend rows');

/** SmoothTransformSchema 的完整变换操作契约 */
export const SmoothTransformSchema = createTransformSchema(BuiltinDataTransform.Smooth, SmoothParamsSchema).describe(
  'SmoothTransform operation',
);

/** smooth 变换（回归趋势线采样，改行数） */
export type IRDataSmoothTransform = ZodInfer<typeof SmoothTransformSchema>;
