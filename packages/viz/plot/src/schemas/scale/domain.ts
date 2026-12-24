import { NonBlankStringSchema, NonNegativeNumberSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, discriminatedUnion, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

/** 连续位置比例尺定义域留白单位常量 */
export const PlotDomainPaddingKind = {
  /** 按比例尺输出范围单位计算留白 */
  Range: 'range',
  /** 按源定义域跨度的比例计算留白 */
  Ratio: 'ratio',
} as const;

/** 位置比例尺定义域留白单位取值 */
export type PlotDomainPaddingKind = ValueOf<typeof PlotDomainPaddingKind>;

const createDomainPaddingBounds = (bound: typeof NonNegativeNumberSchema) => ({
  lower: bound.optional().describe('Padding applied beyond the lower source domain bound'),
  upper: bound.optional().describe('Padding applied beyond the upper source domain bound'),
});

const hasDomainPaddingBound = (padding: { lower?: number; upper?: number }): boolean =>
  padding.lower !== undefined || padding.upper !== undefined;

const RangeDomainPaddingSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Range).optional().describe('Padding unit: range output units by default'),
  ...createDomainPaddingBounds(NonNegativeNumberSchema),
}).refine(hasDomainPaddingBound, 'domainPadding object requires lower or upper');

const RatioDomainPaddingSchema = strictObject({
  kind: literal(PlotDomainPaddingKind.Ratio).describe('Padding measured as a source-domain-span ratio'),
  ...createDomainPaddingBounds(NonNegativeNumberSchema.lt(1)),
}).refine(hasDomainPaddingBound, 'domainPadding object requires lower or upper');

/** 自动留白时图元外缘到绘图区边界的最小净空 */
export const DomainPaddingClearanceSchema = NonNegativeNumberSchema.default(0).describe(
  'Minimum clearance from protected mark extents to automatic plot-area edges in screen drawing units; defaults to 0',
);

/** 指定图元提供的逐点自动留白约束 */
export const MarkDomainPaddingSchema = strictObject({
  kind: literal('mark').describe('Compute automatic ends from named mark extents'),
  marks: array(NonBlankStringSchema)
    .min(1)
    .refine(marks => new Set(marks).size === marks.length, 'Duplicate mark reference')
    .describe('Nonempty unique mark identities consuming this position scale'),
  clearance: union([
    NonNegativeNumberSchema.describe(
      'Minimum clearance from protected mark extents to automatic plot-area edges in screen drawing units',
    ),
    strictObject({
      lower: NonNegativeNumberSchema.optional().describe('Minimum clearance at the first domain end'),
      upper: NonNegativeNumberSchema.optional().describe('Minimum clearance at the last domain end'),
    }),
  ]).optional(),
  lower: NonNegativeNumberSchema.optional().describe(
    'Fixed padding at the first domain end in range units; omitted means automatic',
  ),
  upper: NonNegativeNumberSchema.optional().describe(
    'Fixed padding at the last domain end in range units; omitted means automatic',
  ),
}).refine(
  padding => padding.lower === undefined || padding.upper === undefined,
  'Use range padding when both ends are fixed',
);

const DomainPaddingObjectSchema = discriminatedUnion('kind', [
  RangeDomainPaddingSchema,
  RatioDomainPaddingSchema,
  MarkDomainPaddingSchema,
]);

/** 校验位置比例尺按输出单位、定义域比例或标记范围扩展边界的策略 */
export const DomainPaddingSchema = union([NonNegativeNumberSchema, DomainPaddingObjectSchema]).describe(
  'Position scale domain padding; numbers and omitted kind use range output units, kind ratio uses source domain span fractions, and kind mark derives automatic ends from mark extents',
);

/** 位置比例尺的定义域留白配置 */
export type IRPlotDomainPadding = ZodInfer<typeof DomainPaddingSchema>;

/** 图元驱动的自动留白配置 */
export type IRPlotMarkDomainPadding = Extract<IRPlotDomainPadding, { kind: 'mark' }>;
