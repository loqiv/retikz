import { BuiltinDataScale } from '@retikz/data';
import {
  NonBlankStringSchema,
  NonNegativeIntegerSchema,
  NormalizedFractionSchema,
  PositiveIntegerSchema,
} from '@retikz/foundation';
import { array, literal, number, strictObject, string, union } from 'zod';
import type { infer as ZodInfer, input as ZodInput } from 'zod';

import { scaleReverseField } from './_shared';
import { DomainPaddingSchema } from './domain';

/** 离散比例尺类别值（字符串或数值） */
export const CategoryValueSchema = union([string(), number()]).describe(
  'A category value: string or number (the leaf a band / point scale domain element resolves to)',
);

const categoricalDomainField = array(CategoryValueSchema)
  .optional()
  .describe(
    'Explicit category order takes precedence. Otherwise use the bound field order when supported, then distinct values in first-seen order',
  );

const categoricalPositionBaseShape = {
  name: NonBlankStringSchema.describe('Scale name; referenced by coordinate.x / coordinate.y'),
  domain: categoricalDomainField,
  domainPadding: DomainPaddingSchema.optional().describe(
    'Output range padding beyond existing categorical spacing; mark padding protects individual glyphs',
  ),
  reverse: scaleReverseField,
} as const;

/** 离散型等宽带状比例尺 */
export const BandScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Band).describe(
    'Discriminator: categorical band scale; each category occupies one equal-width band',
  ),
  ...categoricalPositionBaseShape,
  paddingInner: NormalizedFractionSchema.optional().describe(
    'Gap between adjacent bands as a fraction of step, 0..1; default 0.1',
  ),
  paddingOuter: NormalizedFractionSchema.optional().describe(
    'Gap before the first and after the last band as a fraction of step, 0..1; default = paddingInner',
  ),
  align: NormalizedFractionSchema.optional().describe(
    'How outer padding is distributed around the bands, 0..1; default 0.5 (centered)',
  ),
}).describe('Band scale: maps a discrete category set to equal-width bands across the range');

/** 离散型等距点比例尺 */
export const PointScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Point).describe(
    'Discriminator: categorical point scale; categories land on evenly spaced points (zero bandwidth)',
  ),
  ...categoricalPositionBaseShape,
  padding: NormalizedFractionSchema.optional().describe('Outer padding as a fraction of step, 0..1; default 0.5'),
  align: NormalizedFractionSchema.optional().describe('How padding is distributed, 0..1; default 0.5 (centered)'),
}).describe('Point scale: degenerate band (zero width) placing categories on evenly spaced positions');

/** 离散型序数映射比例尺（常用于分类颜色与形状） */
export const OrdinalScaleSchema = strictObject({
  type: literal(BuiltinDataScale.Ordinal).describe(
    'Discriminator: ordinal scale mapping a discrete domain to a discrete output range (typically colors)',
  ),
  name: NonBlankStringSchema.describe('Scale name; referenced by a non-positional channel scale ref'),
  domain: categoricalDomainField,
  range: union([array(number()).min(1), array(string()).min(1)])
    .optional()
    .describe(
      'Non-empty output values cycled across the domain (e.g. color strings); omit to use a default categorical color scheme',
    ),
  rangeIndex: strictObject({
    step: PositiveIntegerSchema.default(1),
    offset: NonNegativeIntegerSchema.default(0),
  })
    .optional()
    .describe('Map category index i to range[(i * step + offset) % range.length], including the theme palette'),
  reverse: scaleReverseField,
}).describe('Ordinal scale: discrete domain to discrete output range (colors); the workhorse for series color');

/** 分类标量取值 */
export type IRPlotCategoryValue = ZodInfer<typeof CategoryValueSchema>;

/** 将离散类别映射为等宽区间的带状比例尺 IR */
export type IRPlotBandScale = ZodInfer<typeof BandScaleSchema>;

/** 将离散类别映射为等距点的点比例尺 IR */
export type IRPlotPointScale = ZodInfer<typeof PointScaleSchema>;

/** 序数比例尺 IR，将离散类别映射到离散视觉输出（如颜色） */
export type IRPlotOrdinalScale = ZodInput<typeof OrdinalScaleSchema>;
