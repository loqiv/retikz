import { CssColorSchema } from '@retikz/core';
import { BuiltinDataScale } from '@retikz/data';
import { createOpenStringSchema, NonBlankStringSchema, PositiveIntegerSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, boolean, literal, number, strictObject, string, tuple, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { NumericPairSchema, scaleReverseField } from './_shared';

/** 内置命名配色方案名 */
export const BuiltinPlotColorScheme = {
  /** 单色蓝色渐变 */
  Blues: 'blues',
  /** 单色绿色渐变 */
  Greens: 'greens',
  /** 单色灰色渐变 */
  Greys: 'greys',
  /** 单色橙色渐变 */
  Oranges: 'oranges',
  /** 单色紫色渐变 */
  Purples: 'purples',
  /** 单色红色渐变 */
  Reds: 'reds',
  /** 感知均匀紫蓝绿黄渐变（默认顺序配色） */
  Viridis: 'viridis',
  /** 感知均匀黑紫红黄渐变 */
  Magma: 'magma',
  /** 感知均匀黑紫橙黄渐变 */
  Inferno: 'inferno',
  /** 感知均匀蓝紫橙黄渐变 */
  Plasma: 'plasma',
  /** 色盲友好蓝灰黄渐变 */
  Cividis: 'cividis',
  /** 高对比度彩虹渐变 */
  Turbo: 'turbo',
  /** 棕-浅灰-青绿发散配色 */
  BrBG: 'brbg',
  /** 紫-浅灰-绿发散配色 */
  PRGn: 'prgn',
  /** 粉红-浅灰-黄绿发散配色 */
  PiYG: 'piyg',
  /** 橙-浅灰-紫发散配色 */
  PuOr: 'puor',
  /** 红-浅灰-蓝发散配色（默认发散配色） */
  RdBu: 'rdbu',
  /** 红-浅灰-深灰发散配色 */
  RdGy: 'rdgy',
  /** 红-黄-蓝发散配色 */
  RdYlBu: 'rdylbu',
  /** 红-黄-绿发散配色 */
  RdYlGn: 'rdylgn',
  /** 光谱红黄绿蓝紫发散配色 */
  Spectral: 'spectral',
} as const;

/** 内置命名配色方案名取值 */
export type BuiltinPlotColorScheme = ValueOf<typeof BuiltinPlotColorScheme>;

const BinCountSchema = PositiveIntegerSchema.min(2);
const BinnedRangeSchema = union([array(number()).min(2), array(string()).min(2)]);

const colorScaleBaseShape = {
  name: NonBlankStringSchema.describe('Scale name; referenced by a non-positional color channel scale ref'),
  reverse: scaleReverseField,
} as const;

const continuousColorBaseShape = {
  ...colorScaleBaseShape,
  nice: boolean().optional().describe('Round the domain to nice human-readable numbers; default false'),
  clamp: boolean().optional().describe('Clamp out-of-domain inputs to the color band ends; default false'),
} as const;

/** 校验非空配色方案名称，具体内置或自定义配色在编译阶段解析 */
export const ColorSchemeNameSchema = createOpenStringSchema(BuiltinPlotColorScheme).describe(
  'Color scheme name: a built-in scheme (e.g. viridis / rdbu) or a custom name registered via options.colorSchemes. Validated as a non-blank string here; an unknown name fails loud at lowering. Interpolator functions never enter the IR — only the name string',
);

const sampledBinColorShape = {
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme sampled at count evenly spaced points to produce the discrete bin colors; a built-in name or a custom one registered via options.colorSchemes; omit to default to viridis at lowering. Overridden by range when both are given',
  ),
  range: BinnedRangeSchema.optional().describe(
    'Explicit discrete bin colors that override scheme; the array length is the bin count',
  ),
} as const;

/** 校验连续单调定义域到单向色带的颜色映射 */
export const SequentialColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Sequential).describe(
    'Discriminator: continuous sequential color scale (monotone quantity to a one-directional color band)',
  ),
  ...continuousColorBaseShape,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent; omit to infer from the bound color field at lowering. Endpoints must be finite; min must be < max (rejected at lowering otherwise); temporal fields use a timestamp extent',
  ),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme to interpolate across the domain; a built-in name or a custom one registered via options.colorSchemes; omit to default to viridis at lowering. Overridden by range when both are given',
  ),
  range: tuple([CssColorSchema, CssColorSchema])
    .optional()
    .describe(
      '[low, high] endpoint colors that override scheme; omit to derive endpoints from the named scheme at lowering',
    ),
}).describe(
  'Sequential color scale: a continuous monotone domain mapped to a one-directional color band; the workhorse for continuous / temporal color',
);

/** 校验围绕有意义中点向两侧发散的连续颜色映射 */
export const DivergingColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Diverging).describe(
    'Discriminator: continuous diverging color scale (a quantity with a meaningful midpoint to a two-sided color band)',
  ),
  ...continuousColorBaseShape,
  domain: tuple([number(), number(), number()])
    .optional()
    .describe(
      '[low, mid, high] input extent around a meaningful midpoint; omit to infer [min, (min+max)/2, max] from the bound field at lowering. Endpoints must be finite; must satisfy low < mid < high (rejected at lowering otherwise)',
    ),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named diverging color scheme to interpolate around the midpoint; a built-in name or a custom one registered via options.colorSchemes; omit to default to rdbu at lowering. Overridden by range when both are given',
  ),
  range: tuple([CssColorSchema, CssColorSchema, CssColorSchema])
    .optional()
    .describe(
      '[low, mid, high] colors that override scheme; omit to derive the two-sided band from the named scheme at lowering',
    ),
}).describe(
  'Diverging color scale: a continuous domain with a meaningful midpoint mapped to a two-sided color band (distinct hues either side, pale center); for profit / loss or deviation-from-mean quantities',
);

/** 校验将连续定义域等宽分箱并赋予离散颜色的比例尺 */
export const QuantizeColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Quantize).describe(
    'Discriminator: quantize color scale (a continuous domain cut into equal-width bins, each bin a discrete color)',
  ),
  ...colorScaleBaseShape,
  ...sampledBinColorShape,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent cut into equal-width bins; omit to infer [min, max] from the bound color field at lowering. Endpoints must be finite',
  ),
  count: BinCountSchema.optional().describe(
    'Number of equal-width bins; omit to default to 5 at lowering. When range is given, the bin count is range.length; if count is also given it must equal range.length, otherwise lowering fails loud',
  ),
}).describe(
  'Quantize color scale: a continuous domain cut into equal-width bins, each bin mapped to one discrete color sampled from a scheme or taken from range',
);

/** 校验按显式升序断点分箱并赋予离散颜色的比例尺 */
export const ThresholdColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Threshold).describe(
    'Discriminator: threshold color scale (user-defined breakpoints cut the domain into bins, each bin a discrete color)',
  ),
  ...colorScaleBaseShape,
  breakpoints: array(number())
    .min(1)
    .describe(
      'Strictly ascending finite breakpoints cutting the value range into breakpoints.length + 1 bins; required (a threshold scale has no default cut points). Ascending order is enforced at lowering',
    ),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme sampled at breakpoints.length + 1 evenly spaced points to produce the discrete bin colors; a built-in name or a custom one registered via options.colorSchemes; omit to default to viridis at lowering. Overridden by range when both are given',
  ),
  range: BinnedRangeSchema.optional().describe(
    'Explicit discrete bin colors that override scheme; length must equal breakpoints.length + 1 (enforced at lowering)',
  ),
}).describe(
  'Threshold color scale: user-defined ascending breakpoints cut the domain into bins, each bin mapped to one discrete color sampled from a scheme or taken from range',
);

/** 校验按数据分位数分箱并赋予离散颜色的比例尺 */
export const QuantileColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Quantile).describe(
    'Discriminator: quantile color scale (the data is cut at quantiles into bins of roughly equal sample count, each bin a discrete color)',
  ),
  ...colorScaleBaseShape,
  ...sampledBinColorShape,
  count: BinCountSchema.optional().describe(
    'Number of quantile bins; omit to default to 5 at lowering. When range is given, the bin count is range.length; if count is also given it must equal range.length, otherwise lowering fails loud',
  ),
}).describe(
  'Quantile color scale: the bound data is cut at quantiles into bins of roughly equal sample count, each bin mapped to one discrete color; the quantile boundaries come from the data, so this scale takes no explicit numeric domain',
);

/** 连续顺序色阶比例尺 IR */
export type IRPlotSequentialColorScale = ZodInfer<typeof SequentialColorScaleSchema>;

/** 连续发散色阶比例尺 IR，围绕中点向两侧发散 */
export type IRPlotDivergingColorScale = ZodInfer<typeof DivergingColorScaleSchema>;

/** 等宽分箱色阶比例尺 IR */
export type IRPlotQuantizeColorScale = ZodInfer<typeof QuantizeColorScaleSchema>;

/** 阈值分箱色阶比例尺 IR，按自定义升序断点切分颜色档位 */
export type IRPlotThresholdColorScale = ZodInfer<typeof ThresholdColorScaleSchema>;

/** 分位分箱色阶比例尺 IR，按数据分位数切分颜色档位 */
export type IRPlotQuantileColorScale = ZodInfer<typeof QuantileColorScaleSchema>;
