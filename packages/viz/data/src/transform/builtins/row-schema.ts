import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, number, object, enum as zodEnum } from 'zod';

import { createTransformSchema } from '../contract';
import { BuiltinDataTransform, JitterAxis, NormalizeBasis, StackOffset } from './constants';

/** 按分组累计数值并生成每行起止字段的变换配置 */
export const StackParamsSchema = object({
  x: NonBlankStringSchema.optional().describe(
    'Grouping key field: rows sharing this value stack together (the categorical axis field); omit to accumulate all rows into a single cumulative chain (e.g. pie wedges)',
  ),
  y: NonBlankStringSchema.describe('Numeric value field that is accumulated within each x group'),
  groupBy: NonBlankStringSchema.optional().describe(
    'Series field ordering segments within each stack (one segment per distinct value); omit to accumulate in data row order',
  ),
  startField: NonBlankStringSchema.optional().describe(
    'Output field for the lower bound of each segment; default "y0"',
  ),
  endField: NonBlankStringSchema.optional().describe('Output field for the upper bound of each segment; default "y1"'),
  offset: zodEnum(StackOffset)
    .optional()
    .describe(
      'Stack baseline offset: zero accumulates from 0; normalize scales non-negative values to 0..1 and rejects finite negative values; diverging separates positive/negative values; center centers the full stack; overlap draws every segment from 0',
    ),
}).describe('Stack transform: within each x group, accumulate y across series and derive [start, end] bounds per row');

/** StackTransformSchema 的完整变换操作契约 */
export const StackTransformSchema = createTransformSchema(BuiltinDataTransform.Stack, StackParamsSchema).describe(
  'StackTransform operation',
);

/** 将非负数值转换为组内占比的变换配置 */
export const NormalizeParamsSchema = object({
  field: NonBlankStringSchema.describe(
    'Non-negative numeric field whose within-group share is computed; finite negative values are rejected and non-finite values count as zero',
  ),
  groupBy: array(NonBlankStringSchema)
    .min(1)
    .optional()
    .describe(
      'Grouping key fields: rows sharing all these values form one normalization group (composite key); omit to normalize all rows against the global sum',
    ),
  basis: zodEnum(NormalizeBasis)
    .optional()
    .describe("Output scale: 'fraction' -> share in [0,1], 'percent' -> share in [0,100]; default 'fraction'"),
  as: NonBlankStringSchema.optional().describe(
    'Output field for the normalized share; omit to overwrite the input field in place',
  ),
}).describe(
  'Normalize transform: divide each row value by its group sum, yielding a within-group share; row-preserving. Compose before a stack transform for percentage stacking',
);

/** NormalizeTransformSchema 的完整变换操作契约 */
export const NormalizeTransformSchema = createTransformSchema(
  BuiltinDataTransform.Normalize,
  NormalizeParamsSchema,
).describe('NormalizeTransform operation');

/** 从单值与基线或双端点字段逐行派生区间的变换配置 */
export const DeriveIntervalParamsSchema = object({
  from: NonBlankStringSchema.optional().describe(
    'Value field driving a baseline-to-value interval (start = baseline, end = field value); omit only when using explicit startFrom / endFrom',
  ),
  baseline: number()
    .optional()
    .describe('Baseline the from-value interval starts at; default 0. Finite-only to keep the IR JSON round-trippable'),
  startFrom: NonBlankStringSchema.optional().describe(
    'Explicit two-field mode: field giving the interval start (pairs with endFrom; takes precedence over from / baseline)',
  ),
  endFrom: NonBlankStringSchema.optional().describe(
    'Explicit two-field mode: field giving the interval end (pairs with startFrom)',
  ),
  startField: NonBlankStringSchema.optional().describe(
    'Output column receiving the start value; startFrom names its source. Omit for "y0".',
  ),
  endField: NonBlankStringSchema.optional().describe(
    'Output column receiving the end value; endFrom names its source. Omit for "y1".',
  ),
}).describe(
  'Derive-interval transform: per-row [start, end] from one value field (baseline-to-value) or two explicit fields; row-preserving. Distinct from stack (which accumulates across rows into a cumulative chain)',
);

/** DeriveIntervalTransformSchema 的完整变换操作契约 */
export const DeriveIntervalTransformSchema = createTransformSchema(
  BuiltinDataTransform.DeriveInterval,
  DeriveIntervalParamsSchema,
).describe(
  'Create an interval on each row. Read endpoints from from/baseline or startFrom/endFrom; write them to startField/endField (otherwise y0/y1).',
);

/** 在数据单位中对数值字段施加确定性扰动的变换配置 */
export const JitterParamsSchema = object({
  axis: zodEnum(JitterAxis)
    .optional()
    .describe(
      "Which positional field(s) to perturb; default 'x'. The jittered field MUST be a continuous numeric field (v1 jitter is a pre-scale offset in data units)",
    ),
  xField: NonBlankStringSchema.optional().describe(
    'Continuous numeric field jittered on the x axis; default "x". Read when axis is "x" or "both"',
  ),
  yField: NonBlankStringSchema.optional().describe(
    'Continuous numeric field jittered on the y axis; default "y". Read when axis is "y" or "both"',
  ),
  amount: NonNegativeNumberSchema.optional().describe(
    'Maximum absolute offset in DATA units added to each value pre-scale; offsets are drawn uniformly from [-amount, +amount]. Default 1. Data-space only',
  ),
  seed: number()
    .int()
    .optional()
    .describe(
      'Integer seed for the deterministic PRNG (mulberry32); the SAME seed reproduces identical offsets across SSR and hydration. Default 0',
    ),
}).describe(
  'Jitter transform: add a deterministic pseudo-random offset in data units to a continuous numeric positional field; row-preserving and JSON-serializable',
);

/** JitterTransformSchema 的完整变换操作契约 */
export const JitterTransformSchema = createTransformSchema(BuiltinDataTransform.Jitter, JitterParamsSchema).describe(
  'JitterTransform operation',
);

/** 堆叠变换（跨行累积区间，保行数） */
export type IRDataStackTransform = ZodInfer<typeof StackTransformSchema>;

/** 归一化变换（组内百分比归一化，保行数） */
export type IRDataNormalizeTransform = ZodInfer<typeof NormalizeTransformSchema>;

/** 区间派生变换（单行派生区间，保行数） */
export type IRDataDeriveIntervalTransform = ZodInfer<typeof DeriveIntervalTransformSchema>;

/** 抖点变换（确定性位置抖动，保行数） */
export type IRDataJitterTransform = ZodInfer<typeof JitterTransformSchema>;
