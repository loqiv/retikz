import { CssColorSchema } from '@retikz/core';
import { BuiltinDataScale } from '@retikz/data';
import { createOpenStringSchema, NonBlankStringSchema, PositiveIntegerSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, literal, number, strictObject, string, tuple, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { niceClampShape, NumericPairSchema, scaleReverseField } from './_shared';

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
  ...niceClampShape,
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

/**
 * 顺序色阶比例尺 Schema，将连续数值单向渐变映射到一条色带（如温度、密度、销量）
 * @description 省略 `domain` 时从绑定字段推导 `[min, max]`；同时指定 `range` 与 `scheme` 时以 `range` 为准，均省略时默认使用 `viridis` 色带
 */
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

/**
 * 发散色阶比例尺 Schema，以基准中点为中心向高低两侧连续渐变（如盈亏、同比涨跌、正负相关性）
 * @description `domain` 为 `[low, mid, high]` 三元组，省略时取 `[min, (min + max) / 2, max]`；同时指定 `range` 与 `scheme` 时以 `range` 为准，均省略时默认使用 `rdbu` 色带
 */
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

/**
 * 等宽分箱比例尺 Schema，将数值范围均匀切成等宽区间并为每档分配一个离散输出值
 * @description 按值域跨度等宽切分而非按样本数均分，数据分布较均匀时最直观；省略 `range` 时按 `count`（默认 `5`）从 `scheme`（默认 `viridis`）等距采样，也可用于 `shape`、`size` 等分档属性通道
 */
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

/**
 * 阈值分箱比例尺 Schema，按固定的升序业务断点将数值切分为多个离散档位（如及格线、空气质量等级）
 * @description `breakpoints` 必填且须严格升序，切成 `breakpoints.length + 1` 档；省略 `range` 时从 `scheme`（默认 `viridis`）等距采样，也可用于 `shape`、`size` 等分档属性通道
 */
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

/**
 * 分位数分箱比例尺 Schema，按样本排名将等量数据划入各档并分配离散输出值（如收入分位、热力排名）
 * @description 切分点直接由绑定数据的样本分布计算，避免偏态数据挤在同一色块中，因此不接受手动 `domain`；省略 `range` 时按 `count`（默认 `5`）从 `scheme`（默认 `viridis`）等距采样，也可用于 `shape`、`size` 等分档属性通道
 */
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

/** 顺序色阶比例尺 IR，将连续数值单向渐变映射到色带 */
export type IRPlotSequentialColorScale = ZodInfer<typeof SequentialColorScaleSchema>;

/** 发散色阶比例尺 IR，以中点为基准向高低两侧连续渐变 */
export type IRPlotDivergingColorScale = ZodInfer<typeof DivergingColorScaleSchema>;

/** 等宽分箱比例尺 IR，按值域等宽切分档位并映射离散输出 */
export type IRPlotQuantizeColorScale = ZodInfer<typeof QuantizeColorScaleSchema>;

/** 阈值分箱比例尺 IR，按固定升序断点切分档位并映射离散输出 */
export type IRPlotThresholdColorScale = ZodInfer<typeof ThresholdColorScaleSchema>;

/** 分位数分箱比例尺 IR，按样本分位数等量切分档位并映射离散输出 */
export type IRPlotQuantileColorScale = ZodInfer<typeof QuantileColorScaleSchema>;
