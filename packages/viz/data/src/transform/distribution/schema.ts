import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, PositiveIntegerSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, discriminatedUnion, literal, number, strictObject, tuple } from 'zod';

import { ReducerMetricsSchema } from '../../operators/reducer';
import { BuiltinDataTransform } from '../constants';
import { createTransformSchema } from '../contract';
import { GroupBySchema, refineMetricGroupFields, refineSampleOutputs } from '../shared';

/** 核密度估计的带宽策略类型 */
export const DensityBandwidthKind = {
  /** 使用 Silverman 经验法则自动估算带宽 */
  Silverman: 'silverman',
  /** 使用显式指定的固定数值带宽 */
  Value: 'value',
} as const;

/** 核密度估计带宽策略取值 */
export type DensityBandwidthKind = ValueOf<typeof DensityBandwidthKind>;

/** 按组独立分桶并保留组键、桶中点、边界与统计结果的变换配置 */
export const BinParamsSchema = strictObject({
  groupBy: GroupBySchema,
  field: NonBlankStringSchema.describe(
    'Continuous source field to bin; its value range is the binning domain unless extent is set',
  ),
  count: PositiveIntegerSchema.optional().describe(
    'Target number of bins; mutually exclusive with step / thresholds; default 10 when no strategy is set',
  ),
  step: PositiveNumberSchema.optional().describe(
    'Fixed bin width in data units; bins tile the domain from the lower bound; mutually exclusive with count / thresholds',
  ),
  thresholds: array(number())
    .min(1)
    .optional()
    .describe(
      'Explicit interior boundaries (sorted ascending); K thresholds yield K+1 edges (extent endpoints fill the ends) and K+1 bins; mutually exclusive with count / step',
    ),
  extent: tuple([number(), number()])
    .optional()
    .describe(
      'Override binning domain [min, max] for every group; default = observed min/max of field within each group',
    ),
  nice: boolean()
    .optional()
    .describe('Round bin boundaries to human-friendly values (count strategy only); default true'),
  startField: NonBlankStringSchema.optional().describe('Output field for each bin lower edge; default "binStart"'),
  endField: NonBlankStringSchema.optional().describe('Output field for each bin upper edge; default "binEnd"'),
  metrics: ReducerMetricsSchema.optional().describe(
    'Per-bin reducer metrics using shared reducer operations; default count as "binCount"',
  ),
})
  .superRefine((params, ctx) => {
    const strategies = [
      ['count', params.count],
      ['step', params.step],
      ['thresholds', params.thresholds],
    ].filter(([, value]) => value !== undefined);
    if (strategies.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: [strategies[1][0] as string],
        message: 'bin strategies count / step / thresholds are mutually exclusive; set at most one',
      });
    }
    if (params.extent !== undefined && params.extent[0] >= params.extent[1]) {
      ctx.addIssue({
        code: 'custom',
        path: ['extent'],
        message: 'bin extent lower bound must be less than upper bound',
      });
    }
    const groupFields = new Set(params.groupBy ?? []);
    for (const [path, field] of [
      ['field', params.field],
      ['startField', params.startField ?? 'binStart'],
      ['endField', params.endField ?? 'binEnd'],
    ]) {
      if (groupFields.has(field))
        ctx.addIssue({
          code: 'custom',
          path: [path],
          message: `bin output field "${field}" must not collide with a groupBy field`,
        });
    }
    const metrics = params.metrics ?? [{ kind: 'count' as const, as: 'binCount' }];
    refineMetricGroupFields(metrics, groupFields, ctx);
  })
  .describe(
    'Bin a continuous field independently within each group, emitting group keys, midpoint, edges and reducer metrics for every bin',
  );

/** BinTransformSchema 的完整变换操作契约 */
export const BinTransformSchema = createTransformSchema(BuiltinDataTransform.Bin, BinParamsSchema).describe(
  'BinTransform operation',
);

/** Gaussian KDE 的自动或显式带宽配置 */
export const DensityBandwidthSchema = discriminatedUnion('kind', [
  strictObject({
    kind: literal(DensityBandwidthKind.Silverman).describe(
      'Bandwidth strategy discriminator: compute Gaussian KDE bandwidth with Silverman rule of thumb',
    ),
  }).describe('Silverman bandwidth strategy'),
  strictObject({
    kind: literal(DensityBandwidthKind.Value).describe(
      'Bandwidth strategy discriminator: use an explicit positive numeric bandwidth',
    ),
    value: PositiveNumberSchema.describe('Explicit positive finite KDE bandwidth in source data units'),
  }).describe('Explicit bandwidth strategy'),
]).describe('Density transform bandwidth strategy');

/** 按组生成一维 Gaussian KDE 采样行的变换配置 */
export const DensityParamsSchema = strictObject({
  field: NonBlankStringSchema.describe('Continuous source field used as the one-dimensional KDE sample value'),
  groupBy: GroupBySchema,
  bandwidth: DensityBandwidthSchema.optional().describe('KDE bandwidth strategy; default Silverman rule of thumb'),
  sampleCount: number()
    .int()
    .min(2)
    .optional()
    .describe('Number of evenly spaced density samples emitted for each group; default 64'),
  extent: tuple([number(), number()])
    .optional()
    .describe(
      'Sample between these two endpoints when the requested interval is fixed. Omit for the observed extent padded by three bandwidths.',
    ),
  xAs: NonBlankStringSchema.describe('Output field receiving each density sample position'),
  densityAs: NonBlankStringSchema.describe('Output field receiving each KDE density value'),
})
  .superRefine(refineSampleOutputs)
  .describe('Density transform: sample one-dimensional Gaussian KDE rows');

/** DensityTransformSchema 的完整变换操作契约 */
export const DensityTransformSchema = createTransformSchema(BuiltinDataTransform.Density, DensityParamsSchema).describe(
  'Emit KDE samples per group. A fixed sampling interval belongs in extent, not bandwidth or sampleCount.',
);

/** 分箱变换（连续分箱，改行数） */
export type IRDataBinTransform = ZodInfer<typeof BinTransformSchema>;

/** density 带宽策略（Silverman 默认或显式正数带宽） */
export type IRDataDensityBandwidth = ZodInfer<typeof DensityBandwidthSchema>;

/** density 变换（一维 KDE 采样，改行数） */
export type IRDataDensityTransform = ZodInfer<typeof DensityTransformSchema>;
