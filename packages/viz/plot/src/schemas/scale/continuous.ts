import { BuiltinDataScale } from '@retikz/data';
import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import { boolean, literal, number, strictObject } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { NumericPairSchema, positionScaleNameField, scaleReverseField } from './_shared';
import { DomainPaddingSchema } from './domain';

const positionScaleRangeField = NumericPairSchema.optional().describe(
  '[start, end] output extent in plot-area units; omit to derive from the coordinate extent at lowering',
);

const continuousPositionBaseShape = {
  reverse: scaleReverseField,
  domainPadding: DomainPaddingSchema.optional().describe(
    'Numbers use range output units, ratio uses source domain span fractions, and mark uses named mark extents. When omitted, point layers can reserve their maximum radius. Set 0 to disable padding at both ends',
  ),
  singleValueSpan: PositiveNumberSchema.optional().describe(
    'Fallback domain span used when the resolved domain collapses to a single value',
  ),
} as const;

const continuousNiceClampShape = {
  nice: boolean().optional().describe('Round the domain to nice numbers; default false'),
  clamp: boolean().optional().describe('Clamp out-of-domain inputs to the range ends; default false'),
} as const;

/** 校验从数值定义域连续线性映射到输出范围的比例尺 */
export const LinearScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Linear).describe('Discriminator: continuous linear scale'),
  ...continuousPositionBaseShape,
  name: positionScaleNameField,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; omit to infer from the bound dataset fields at lowering',
  ),
  range: positionScaleRangeField,
  nice: boolean().optional().describe('Round the domain to nice human-readable numbers; default false'),
  clamp: continuousNiceClampShape.clamp,
}).describe('Linear scale: a continuous numeric mapping from domain to range');

/** 校验以毫秒时间戳为输入、按可读时间边界生成刻度的时间比例尺 */
export const TimeScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Time).describe('Discriminator: continuous time scale over epoch-millisecond instants'),
  ...continuousPositionBaseShape,
  name: positionScaleNameField,
  domain: NumericPairSchema.optional().describe(
    '[startMs, endMs] epoch-millisecond extent; omit to infer from the bound field timestamps at lowering. Dates never enter the IR — only millisecond numbers',
  ),
  nice: boolean()
    .optional()
    .describe('Round the domain outward to nice time boundaries (day / month / year); default false'),
  clamp: boolean().optional().describe('Clamp out-of-domain instants to the range ends; default false'),
}).describe(
  'Time scale: continuous mapping from time instants (epoch ms) to range; ticks land on human-readable time boundaries',
);

/** 校验连续对数映射的位置比例尺 */
export const LogScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Log).describe(
    'Discriminator: continuous logarithmic scale (domain must be strictly positive)',
  ),
  ...continuousPositionBaseShape,
  name: positionScaleNameField,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent, both strictly > 0; omit to infer from the positive field values at lowering. Non-positive bounds are rejected at lowering',
  ),
  range: positionScaleRangeField,
  base: number().gt(1).optional().describe('Logarithm base; default 10'),
  nice: boolean().optional().describe('Round the domain outward to nice powers of the base; default false'),
  clamp: continuousNiceClampShape.clamp,
}).describe(
  'Log scale: continuous logarithmic mapping; valid only on point / line marks (interval / area baseline includes 0)',
);

/** 校验按指定指数进行连续幂映射的位置比例尺 */
export const PowScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Pow).describe('Discriminator: continuous power scale'),
  ...continuousPositionBaseShape,
  ...continuousNiceClampShape,
  name: positionScaleNameField,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; omit to infer from the field values at lowering. A non-integer exponent requires a non-negative domain (rejected at lowering otherwise)',
  ),
  range: positionScaleRangeField,
  exponent: number().optional().describe('Power exponent; default 2'),
}).describe('Pow scale: continuous power mapping y = m·x^exponent + b; valid only on point / line marks');

/** 校验按平方根映射数值的位置比例尺，可用于面积感知的尺寸编码 */
export const SqrtScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Sqrt).describe(
    'Discriminator: continuous square-root scale (pow with exponent 0.5; area-perceptual)',
  ),
  ...continuousPositionBaseShape,
  ...continuousNiceClampShape,
  name: NonBlankStringSchema.describe('Scale name; referenced by coordinate.x / coordinate.y or a size channel'),
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent, both ≥ 0; omit to infer from the field values at lowering. Negative bounds are rejected at lowering',
  ),
  range: NumericPairSchema.optional().describe(
    '[start, end] output extent in plot-area units (or px radius for a size channel); omit to derive at lowering',
  ),
}).describe(
  'Sqrt scale: continuous square-root mapping (area-perceptual); valid only on point / line marks; also the default derivation target for the size channel',
);

/** 校验近零线性、两端对数且支持跨零数据的对称对数比例尺 */
export const SymlogScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Symlog).describe(
    'Discriminator: continuous symmetric-log scale (linear near zero, logarithmic in the tails; admits zero and negative values)',
  ),
  ...continuousPositionBaseShape,
  ...continuousNiceClampShape,
  name: positionScaleNameField,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; may cross zero or be negative; omit to infer from the field values at lowering',
  ),
  range: positionScaleRangeField,
  constant: PositiveNumberSchema.optional().describe(
    'Width of the linear region around zero (the symlog constant); larger flattens more of the center toward linear; default 1',
  ),
}).describe(
  'Symlog scale: continuous bi-symmetric-log mapping, linear near zero and logarithmic in the tails, so it handles wide-range data that crosses or includes zero (unlike log); valid only on point / line marks',
);

/** 校验使面积与输入值成比例的半径映射比例尺 */
export const RadialScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Radial).describe(
    'Discriminator: continuous radial scale whose output radius is area-true (the square-root mapping that makes encoded area proportional to value)',
  ),
  ...continuousPositionBaseShape,
  ...continuousNiceClampShape,
  name: NonBlankStringSchema.describe('Scale name; referenced by coordinate.x / coordinate.y or a polar radius role'),
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; omit to infer from the field values at lowering',
  ),
  range: NumericPairSchema.optional().describe(
    '[innerRadius, outerRadius] output extent in plot-area units; omit to derive from the coordinate extent at lowering',
  ),
}).describe(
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
