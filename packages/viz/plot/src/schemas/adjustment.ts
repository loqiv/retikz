import {
  JsonValueSchema,
  NonBlankStringSchema,
  NonNegativeNumberSchema,
  NormalizedFractionSchema,
  PositiveNumberSchema,
} from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, literal, number, object, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

/** 内置位置调整类型常量 */
export const BuiltinPlotPositionAdjustment = {
  /** 在位置比例尺输出空间内执行确定性抖动 */
  Jitter: 'jitter',
} as const;

/** 内置位置调整类型值 */
export type BuiltinPlotPositionAdjustment = ValueOf<typeof BuiltinPlotPositionAdjustment>;

/** 抖动比例跨度类型常量 */
export const JitterSpanKind = {
  /** 按离散比例尺步长的比例指定抖动宽度 */
  Ratio: 'ratio',
} as const;

/** 抖动比例跨度类型取值 */
export type JitterSpanKind = ValueOf<typeof JitterSpanKind>;

/** 抖动内置随机分布类型常量 */
export const PlotRandomDistributionKind = {
  /** 在 `[-1, 1]` 区间上的均匀分布 */
  Uniform: 'uniform',
  /** 截断在 `[-1, 1]` 区间上的零均值正态分布 */
  Normal: 'normal',
} as const;

/** 抖动内置随机分布类型取值 */
export type PlotRandomDistributionKind = ValueOf<typeof PlotRandomDistributionKind>;

/** 按离散步长比例表示的抖动宽度 */
export const JitterRatioSpanSchema = strictObject({
  kind: literal(JitterSpanKind.Ratio),
  value: NormalizedFractionSchema.describe('Fraction of the resolved discrete position scale step'),
}).describe('Jitter span expressed as a 0..1 fraction of the resolved discrete scale step');

/** 抖动总散布宽度（数值或步长比例） */
export const JitterSpanSchema = union([NonNegativeNumberSchema, JitterRatioSpanSchema]).describe(
  'Total jitter span in mapped-role units or as a 0..1 ratio of discrete scale step',
);

const UniformRandomDistributionSchema = strictObject({
  kind: literal(PlotRandomDistributionKind.Uniform),
}).describe('Uniform jitter distribution over the normalized -1..1 support');

const NormalRandomDistributionSchema = strictObject({
  kind: literal(PlotRandomDistributionKind.Normal),
  sigma: PositiveNumberSchema.optional().describe(
    'Standard deviation relative to half of the jitter span; default 0.5',
  ),
}).describe('Zero-mean normal jitter distribution truncated to the normalized -1..1 support');

/** 抖动随机分布策略（均匀或正态） */
export const PlotRandomDistributionSchema = union([
  UniformRandomDistributionSchema,
  NormalRandomDistributionSchema,
]).describe('Built-in random distribution used to sample a bounded jitter offset');

/** 离散角色空间确定性抖动调整 */
export const JitterPositionAdjustmentSchema = strictObject({
  kind: literal(BuiltinPlotPositionAdjustment.Jitter),
  role: NonBlankStringSchema.optional().describe(
    'Coordinate role to jitter; omit only when exactly one discrete role can be selected',
  ),
  span: JitterSpanSchema.optional().describe('Total jitter span; default is ratio 0.3'),
  distribution: PlotRandomDistributionSchema.optional().describe('Random distribution; default is uniform'),
  seed: number()
    .optional()
    .describe('Deterministic random seed (coerced to a signed 32-bit integer via seed | 0); default 0'),
}).describe('Role-space deterministic jitter applied after position scale mapping and before coordinate projection');

/** 自定义位置调整开放配置 */
export const CustomPositionAdjustmentSchema = object({
  kind: NonBlankStringSchema.refine(kind => kind !== BuiltinPlotPositionAdjustment.Jitter, {
    message: 'custom position adjustment kind must not collide with a built-in kind',
  }).describe('Custom adjustment discriminator resolved through PlotsLoweringOptions.definitions.positionAdjustments'),
})
  .catchall(JsonValueSchema)
  .describe('Custom JSON-safe position adjustment operation validated by a runtime definition');

/** 位置调整操作（内置或自定义） */
export const PositionAdjustmentOperationSchema = union([
  JitterPositionAdjustmentSchema,
  CustomPositionAdjustmentSchema,
]).describe('Position adjustment operation resolved by the shared runtime registry');

/** 图元有序位置调整配置 */
export const MarkPlacementSchema = strictObject({
  adjustments: array(PositionAdjustmentOperationSchema)
    .min(1)
    .describe('Ordered position adjustments; role-space operations run before screen-space operations'),
}).describe('Mark placement configuration between position encoding and mark geometry');

/** 按离散步长比例表示的抖动总宽度 */
export type IRPlotJitterRatioSpan = ZodInfer<typeof JitterRatioSpanSchema>;

/** 抖动总宽度，支持数值或离散步长比例 */
export type IRPlotJitterSpan = ZodInfer<typeof JitterSpanSchema>;

/** 抖动使用的内置随机分布 */
export type IRPlotRandomDistribution = ZodInfer<typeof PlotRandomDistributionSchema>;

/** 内置抖动位置调整配置 */
export type IRPlotJitterPositionAdjustment = ZodInfer<typeof JitterPositionAdjustmentSchema>;

/** 自定义位置调整配置 */
export type IRPlotCustomPositionAdjustment = ZodInfer<typeof CustomPositionAdjustmentSchema>;

/** 内置或自定义位置调整配置 */
export type IRPlotPositionAdjustmentOperation = ZodInfer<typeof PositionAdjustmentOperationSchema>;

/** Mark 的位置调整（placement）配置 */
export type IRPlotMarkPlacement = ZodInfer<typeof MarkPlacementSchema>;
