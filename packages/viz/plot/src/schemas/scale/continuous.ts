import { BuiltinDataScale, parseScaleOperation } from '@retikz/data';
import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import { literal, number, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { niceClampShape, NumericPairSchema, scaleReverseField } from './_shared';
import { DomainPaddingSchema } from './domain';

const powDefaultExponent = parseScaleOperation({ kind: BuiltinDataScale.Pow }).params?.exponent;

/** 连续幂比例尺的默认指数（与 `@retikz/data` 内置参数契约同源） */
export const DEFAULT_POW_EXPONENT: number = typeof powDefaultExponent === 'number' ? powDefaultExponent : 2;

const continuousPositionBaseShape = {
  name: NonBlankStringSchema.describe('Scale name; referenced by a coordinate role or a numeric visual channel'),
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; omit to infer from the bound field values at lowering',
  ),
  ...niceClampShape,
  reverse: scaleReverseField,
  domainPadding: DomainPaddingSchema.optional().describe(
    'Numbers use range output units, ratio uses source domain span fractions, and mark uses named mark extents. When omitted, point layers can reserve their maximum radius. Set 0 to disable padding at both ends',
  ),
  singleValueSpan: PositiveNumberSchema.optional().describe(
    'Fallback domain span used when the resolved domain collapses to a single value',
  ),
} as const;

const continuousNumericBaseShape = {
  ...continuousPositionBaseShape,
  range: NumericPairSchema.optional().describe(
    '[start, end] output extent in plot-area units (or channel output units for a numeric visual channel); omit to derive at lowering',
  ),
} as const;

/** 连续线性比例尺 */
export const LinearScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Linear).describe('Discriminator: continuous linear scale'),
  ...continuousNumericBaseShape,
}).describe('Linear scale: a continuous numeric mapping from domain to range');

/** 连续时间比例尺（毫秒时间戳） */
export const TimeScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Time).describe('Discriminator: continuous time scale over epoch-millisecond instants'),
  ...continuousPositionBaseShape,
}).describe(
  'Time scale: continuous mapping from time instants (epoch ms) to range; ticks land on human-readable time boundaries',
);

/** 连续对数比例尺 */
export const LogScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Log).describe(
    'Discriminator: continuous logarithmic scale (domain must be strictly positive)',
  ),
  ...continuousNumericBaseShape,
  base: number().gt(1).optional().describe('Logarithm base; default 10'),
})
  .refine(scale => scale.domain === undefined || (scale.domain[0] > 0 && scale.domain[1] > 0), {
    path: ['domain'],
    message: 'log scale domain must be strictly positive',
  })
  .describe(
    'Log scale: continuous logarithmic mapping; disallowed on value axes with data-space baselines (interval or path encodings.baseline { value }/{ field }); allowed on open marks, closed polygons, and { fraction } baselines',
  );

/** 连续幂比例尺 */
export const PowScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Pow).describe('Discriminator: continuous power scale'),
  ...continuousNumericBaseShape,
  exponent: number().optional().describe('Power exponent; default 2'),
})
  .refine(
    scale => {
      if (scale.domain === undefined) return true;
      const exponent = scale.exponent ?? DEFAULT_POW_EXPONENT;
      return Number.isInteger(exponent) || (scale.domain[0] >= 0 && scale.domain[1] >= 0);
    },
    {
      path: ['domain'],
      message: 'pow scale with non-integer exponent requires a non-negative domain',
    },
  )
  .describe(
    'Pow scale: continuous power mapping y = m·x^exponent + b; disallowed on value axes with data-space baselines (interval or path encodings.baseline { value }/{ field }); allowed on open marks, closed polygons, and { fraction } baselines',
  );

/** 连续平方根比例尺 */
export const SqrtScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Sqrt).describe(
    'Discriminator: continuous square-root scale (pow with exponent 0.5; area-perceptual)',
  ),
  ...continuousNumericBaseShape,
})
  .refine(scale => scale.domain === undefined || (scale.domain[0] >= 0 && scale.domain[1] >= 0), {
    path: ['domain'],
    message: 'sqrt scale domain must be non-negative',
  })
  .describe(
    'Sqrt scale: continuous square-root mapping (area-perceptual); disallowed on value axes with data-space baselines (interval or path encodings.baseline { value }/{ field }); allowed on open marks, closed polygons, and { fraction } baselines; also the default derivation target for the size channel',
  );

/** 连续对称对数比例尺（支持零与负值） */
export const SymlogScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Symlog).describe(
    'Discriminator: continuous symmetric-log scale (linear near zero, logarithmic in the tails; admits zero and negative values)',
  ),
  ...continuousNumericBaseShape,
  constant: PositiveNumberSchema.optional().describe(
    'Width of the linear region around zero (the symlog constant); larger flattens more of the center toward linear; default 1',
  ),
}).describe(
  'Symlog scale: continuous bi-symmetric-log mapping, linear near zero and logarithmic in the tails, so it handles wide-range data that crosses or includes zero (unlike log); disallowed on value axes with data-space baselines (interval or path encodings.baseline { value }/{ field }); allowed on open marks, closed polygons, and { fraction } baselines',
);

/** 面积感知径向比例尺 */
export const RadialScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Radial).describe(
    'Discriminator: continuous radial scale whose output radius is area-true (the square-root mapping that makes encoded area proportional to value)',
  ),
  ...continuousNumericBaseShape,
})
  .refine(scale => scale.domain === undefined || (scale.domain[0] >= 0 && scale.domain[1] >= 0), {
    path: ['domain'],
    message: 'radial scale domain must be non-negative',
  })
  .describe(
    'Radial scale: continuous mapping whose output radius is area-true (encoded area is proportional to value); the natural value scale for polar / rose (Nightingale) charts',
  );

/** 线性比例尺 IR */
export type IRPlotLinearScale = ZodInfer<typeof LinearScaleSchema>;

/** 时间比例尺 IR，映射毫秒时间戳 */
export type IRPlotTimeScale = ZodInfer<typeof TimeScaleSchema>;

/** 对数比例尺 IR，定义域须全为正数 */
export type IRPlotLogScale = ZodInfer<typeof LogScaleSchema>;

/** 幂比例尺 IR */
export type IRPlotPowScale = ZodInfer<typeof PowScaleSchema>;

/** 平方根比例尺 IR，面积感知且为 `size` 通道默认派生目标 */
export type IRPlotSqrtScale = ZodInfer<typeof SqrtScaleSchema>;

/** 对称对数比例尺 IR，适用于跨零或含负值的宽幅数据 */
export type IRPlotSymlogScale = ZodInfer<typeof SymlogScaleSchema>;

/** 径向比例尺 IR，输出面积感知半径，适用于极坐标或玫瑰图 */
export type IRPlotRadialScale = ZodInfer<typeof RadialScaleSchema>;
