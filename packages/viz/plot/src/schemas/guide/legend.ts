import {
  DrawableInstanceSchema,
  hasNonBlankTextBlockContent,
  PaintValueSchema,
  Side,
  TextBlockSchema,
} from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema, PositiveNumberSchema } from '@retikz/foundation';
import { LayoutGapSchema, LayoutRowColumnGapSchema } from '@retikz/layout';
import { LegendDirection } from '@retikz/standard/presentation';
import type { infer as ZodInfer } from 'zod';
import { array, enum as zodEnum, literal, strictObject, union } from 'zod';

import { GuideTextStyleSchema, GuideTickLabelFormatSchema, GuideTickSourceSchema, PlotGuide } from './_shared';

/** 图例符号尺寸适配策略常量 */
export const LegendSymbolFit = {
  /** 将尺寸图例符号缩放适配到 `symbolSize` 盒内 */
  Fit: 'fit',
  /** 保留通道描述符给出的原始半径 */
  Preserve: 'preserve',
} as const;

/** 图例符号尺寸适配策略取值 */
export type LegendSymbolFit = ValueOf<typeof LegendSymbolFit>;

/** 叠加分类图例符号原语类型常量 */
export const LegendSymbolKind = {
  /** 点符号 */
  Point: 'point',
  /** 线符号 */
  Line: 'line',
} as const;

/** 叠加分类图例符号原语类型取值 */
export type LegendSymbolKind = ValueOf<typeof LegendSymbolKind>;

/** 图例视觉样式配置 */
export const LegendGuideStyleSchema = strictObject({
  swatchSize: PositiveNumberSchema.optional().describe('Legend swatch baseline size in user units'),
  sampleGap: LayoutGapSchema.optional().describe('Gap between a legend sample and its label, in user units'),
  gap: LayoutRowColumnGapSchema.optional().describe(
    'Gap between adjacent legend entries; a number applies uniformly to row and column',
  ),
  titleGap: LayoutGapSchema.optional().describe('Gap between legend title and the first entry, in user units'),
  rampLength: PositiveNumberSchema.optional().describe('Continuous legend ramp long edge length in user units'),
  rampThickness: PositiveNumberSchema.optional().describe('Continuous legend ramp short edge thickness in user units'),
  symbolSize: PositiveNumberSchema.optional().describe(
    'Target visual box size for symbol-like legend entries; omit = swatchSize',
  ),
  symbolScale: PositiveNumberSchema.optional().describe(
    'Scale factor applied to legend symbols after the fit strategy; omit = 1',
  ),
  symbolFit: zodEnum(LegendSymbolFit)
    .optional()
    .describe('How size legend symbols map descriptor radius into the legend symbol box; omit = fit'),
  title: GuideTextStyleSchema.optional().describe('Legend title text style'),
  label: GuideTextStyleSchema.optional().describe('Legend entry label text style'),
}).describe(
  'Legend visual style tokens. Semantic fields such as position, direction, ticks, and tick label format stay on the legend guide root',
);

/** 图例引导组件配置 */
export const LegendGuideSchema = strictObject({
  type: literal(PlotGuide.Legend).describe(
    'Discriminator: a legend that visualizes a non-positional channel as swatches, a ramp, binned classes, or graduated symbols',
  ),
  channel: NonBlankStringSchema.describe(
    'Non-positional channel name this legend visualizes; matched against compiled channel scale descriptors',
  ),
  scale: NonBlankStringSchema.optional().describe(
    'Disambiguating scale name when the channel is driven by more than one scale; omit when the channel has a single scale (more than one and omitted is a fail-loud error during lowering)',
  ),
  symbols: array(
    strictObject({
      kind: zodEnum(LegendSymbolKind).describe('Primitive used in an overlaid categorical legend symbol'),
      scale: NonBlankStringSchema.optional().describe('Bound color scale with the same ordered domain as the legend'),
      paint: PaintValueSchema.optional().describe('Explicit symbol paint; overrides scale color'),
    }).refine(symbol => symbol.paint !== undefined || symbol.scale !== undefined, {
      message: 'A legend symbol requires paint or scale',
    }),
  )
    .min(1)
    .optional()
    .describe('Ordered overlaid symbols for a categorical color legend; each requires a paint or bound scale'),
  zIndex: DrawableInstanceSchema.shape.zIndex.describe('Core zIndex override applied to the generated legend scope'),
  title: TextBlockSchema.refine(hasNonBlankTextBlockContent, {
    message: 'legend title text must not be empty',
  })
    .optional()
    .describe('Legend title text block rendered above the entries; omit for no title'),
  position: zodEnum(Side)
    .optional()
    .describe(
      'Which side of the plot area the legend reserves a band on; omit = right (default applied during lowering)',
    ),
  direction: zodEnum(LegendDirection)
    .optional()
    .describe(
      'How legend entries are laid out; omit to derive from position (left/right -> vertical, top/bottom -> horizontal, applied during lowering)',
    ),
  ticks: GuideTickSourceSchema.optional().describe(
    'Legend ramp tick source; size legends read count only. Discrete legends ignore tick source but still honor tickLabels=false',
  ),
  tickLabels: union([literal(false), GuideTickLabelFormatSchema])
    .optional()
    .describe('Legend label switch and ramp tick label format; false hides labels, object formats ramp tick labels'),
  style: LegendGuideStyleSchema.optional().describe(
    'Legend-local visual token overrides. This does not change channel, scale, position, direction, or tick source semantics',
  ),
}).describe(
  'Legend guide: visualizes a non-positional channel, with form derived from the color scale or ValueChannelScaleDescriptor.legendForm',
);

/** 图例引导组件 IR，具体展现形式由颜色比例尺或通道比例尺描述符的 `legendForm` 决定 */
export type IRPlotLegendGuide = ZodInfer<typeof LegendGuideSchema>;
