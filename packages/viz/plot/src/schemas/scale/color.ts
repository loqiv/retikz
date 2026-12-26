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

/** 配色方案名称（内置或自定义） */
export const ColorSchemeNameSchema = createOpenStringSchema(BuiltinPlotColorScheme).describe(
  'Built-in color scheme name (e.g. viridis, rdbu) or custom name registered via options.colorSchemes.',
);

const colorScaleBaseShape = {
  name: NonBlankStringSchema.describe('Scale name; referenced by a non-positional color channel scale ref'),
  reverse: scaleReverseField,
} as const;

const continuousColorBaseShape = {
  ...colorScaleBaseShape,
  ...niceClampShape,
} as const;

const sampledBinColorShape = {
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme sampled evenly across bins; defaults to viridis. Overridden by range.',
  ),
  range: BinnedRangeSchema.optional().describe(
    'Explicit discrete bin colors overriding scheme; array length defines the bin count.',
  ),
} as const;

/** 连续单向顺序色阶比例尺 */
export const SequentialColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Sequential).describe('Discriminator: continuous sequential color scale'),
  ...continuousColorBaseShape,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent (min < max); inferred from bound field if omitted.',
  ),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme interpolated across the domain; defaults to viridis. Overridden by range.',
  ),
  range: tuple([CssColorSchema, CssColorSchema]).optional().describe('[low, high] endpoint colors overriding scheme.'),
})
  .refine(scale => scale.domain === undefined || scale.domain[0] < scale.domain[1], {
    path: ['domain'],
    message: 'sequential color scale domain must satisfy min < max',
  })
  .describe('Continuous monotone sequential color scale.');

/** 围绕中点双向发散色阶比例尺 */
export const DivergingColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Diverging).describe('Discriminator: continuous diverging color scale'),
  ...continuousColorBaseShape,
  domain: tuple([number(), number(), number()])
    .optional()
    .describe('[low, mid, high] input extent (low < mid < high); inferred from bound field if omitted.'),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named diverging color scheme interpolated around the midpoint; defaults to rdbu. Overridden by range.',
  ),
  range: tuple([CssColorSchema, CssColorSchema, CssColorSchema])
    .optional()
    .describe('[low, mid, high] colors overriding scheme.'),
})
  .refine(
    scale => scale.domain === undefined || (scale.domain[0] < scale.domain[1] && scale.domain[1] < scale.domain[2]),
    {
      path: ['domain'],
      message: 'diverging color scale domain must satisfy low < mid < high',
    },
  )
  .describe('Continuous two-sided diverging color scale around a midpoint.');

/** 按值域等宽分箱比例尺 */
export const QuantizeColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Quantize).describe('Discriminator: equal-width quantize color scale'),
  ...colorScaleBaseShape,
  ...sampledBinColorShape,
  domain: NumericPairSchema.optional().describe(
    '[min, max] input extent (min < max); inferred from bound field if omitted.',
  ),
  count: BinCountSchema.optional().describe(
    'Equal-width bin count (defaults to 5); must match range.length when both are provided.',
  ),
})
  .superRefine((scale, context) => {
    if (scale.domain !== undefined && scale.domain[0] >= scale.domain[1]) {
      context.addIssue({
        code: 'custom',
        path: ['domain'],
        message: 'quantize scale domain must satisfy min < max',
      });
    }
    if (scale.count !== undefined && scale.range !== undefined && scale.count !== scale.range.length) {
      context.addIssue({
        code: 'custom',
        path: ['count'],
        message: 'quantize scale count must equal range.length when both are provided',
      });
    }
  })
  .describe('Equal-width binned quantize color scale.');

/** 按固定断点分箱比例尺 */
export const ThresholdColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Threshold).describe('Discriminator: explicit-breakpoint threshold color scale'),
  ...colorScaleBaseShape,
  breakpoints: array(number())
    .min(1)
    .describe('Strictly ascending breakpoints cutting the domain into breakpoints.length + 1 bins.'),
  scheme: ColorSchemeNameSchema.optional().describe(
    'Named color scheme sampled at breakpoints.length + 1 points; defaults to viridis. Overridden by range.',
  ),
  range: BinnedRangeSchema.optional().describe(
    'Explicit discrete bin colors overriding scheme; length must equal breakpoints.length + 1.',
  ),
})
  .superRefine((scale, context) => {
    for (let index = 1; index < scale.breakpoints.length; index += 1) {
      if (scale.breakpoints[index] <= scale.breakpoints[index - 1]) {
        context.addIssue({
          code: 'custom',
          path: ['breakpoints', index],
          message: 'threshold scale breakpoints must be strictly ascending',
        });
        break;
      }
    }
    if (scale.range !== undefined && scale.range.length !== scale.breakpoints.length + 1) {
      context.addIssue({
        code: 'custom',
        path: ['range'],
        message: 'threshold scale range length must equal breakpoints.length + 1',
      });
    }
  })
  .describe('Threshold color scale binned by explicit ascending breakpoints.');

/** 按样本分位数分箱比例尺 */
export const QuantileColorScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Quantile).describe('Discriminator: sample-quantile color scale'),
  ...colorScaleBaseShape,
  ...sampledBinColorShape,
  count: BinCountSchema.optional().describe(
    'Quantile bin count (defaults to 5); must match range.length when both are provided.',
  ),
})
  .refine(scale => scale.count === undefined || scale.range === undefined || scale.count === scale.range.length, {
    path: ['count'],
    message: 'quantile scale count must equal range.length when both are provided',
  })
  .describe('Quantile color scale binned by equal-sample-count data quantiles.');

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
