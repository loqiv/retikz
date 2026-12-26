import { NonNegativeIntegerSchema, NonNegativeNumberSchema, PositiveNumberSchema } from '@retikz/foundation';
import type { ValueOf } from '@retikz/foundation';
import { array, discriminatedUnion, enum as zodEnum, literal, strictObject, union } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { TableBordersSchema } from './border';

/** Table 轨道尺寸判别值 */
export const TableTrackSizeKind = {
  /** 固定尺寸 */
  Fixed: 'fixed',
  /** 内容自然尺寸 */
  Auto: 'auto',
  /** 剩余空间弹性份额 */
  Fraction: 'fraction',
  /** 带上下界的尺寸 */
  Minmax: 'minmax',
} as const;

/** Table 轨道尺寸判别值 */
export type TableTrackSizeKind = ValueOf<typeof TableTrackSizeKind>;

/** 表格轨道尺寸类型 */
export const TableTrackSizeKindSchema = zodEnum(TableTrackSizeKind).describe(
  'Discriminator for a Table track sizing variant.',
);

/** 表格固定轨道尺寸配置 */
export const TableFixedTrackSizeSchema = strictObject({
  kind: literal(TableTrackSizeKind.Fixed).describe('Discriminator for an explicit fixed track size.'),
  value: NonNegativeNumberSchema.describe('Nonnegative fixed track size.'),
}).describe('Table track with an explicit nonnegative size.');

/** 表格自适应轨道尺寸配置 */
export const TableAutoTrackSizeSchema = strictObject({
  kind: literal(TableTrackSizeKind.Auto).describe('Discriminator for a content-sized track.'),
}).describe('Table track sized from its canonical content contribution.');

/** 表格弹性比例轨道尺寸配置 */
export const TableFractionTrackSizeSchema = strictObject({
  kind: literal(TableTrackSizeKind.Fraction).describe('Discriminator for a fractional track.'),
  weight: PositiveNumberSchema.optional().describe('Positive flex weight. Omitted fields use 1 at runtime.'),
}).describe('Table track that receives a weighted share of constrained remaining space.');

const TableMinTrackSizeSchema = union([TableFixedTrackSizeSchema, TableAutoTrackSizeSchema]);

const TableMaxTrackSizeSchema = union([
  TableFixedTrackSizeSchema,
  TableAutoTrackSizeSchema,
  TableFractionTrackSizeSchema,
]);

/** 表格上下界约束轨道尺寸配置 */
export const TableMinmaxTrackSizeSchema = strictObject({
  kind: literal(TableTrackSizeKind.Minmax).describe('Discriminator for a bounded Table track.'),
  min: TableMinTrackSizeSchema.describe('Fixed or content-derived lower track bound.'),
  max: TableMaxTrackSizeSchema.describe('Fixed, content-derived, or fractional upper track bound.'),
})
  .refine(
    track =>
      track.min.kind !== TableTrackSizeKind.Fixed ||
      track.max.kind !== TableTrackSizeKind.Fixed ||
      track.min.value <= track.max.value,
    { path: ['max', 'value'], error: 'fixed max must be greater than or equal to fixed min' },
  )
  .describe('Table track constrained by explicit minimum and maximum sizing variants.');

/** 表格轨道尺寸配置 */
export const TableTrackSizeSchema = discriminatedUnion('kind', [
  TableFixedTrackSizeSchema,
  TableAutoTrackSizeSchema,
  TableFractionTrackSizeSchema,
  TableMinmaxTrackSizeSchema,
]).describe('Table track size: fixed, auto, fraction, or minmax.');

/** 表格单轨道尺寸覆盖配置 */
export const TableTrackOverrideSchema = strictObject({
  index: NonNegativeIntegerSchema.describe('Canonical zero-based track index.'),
  size: TableTrackSizeSchema.describe('Track size that replaces the axis default at this index.'),
}).describe('Sparse Table track-size override addressed by canonical index.');

/** 表格轨道尺寸覆盖列表 */
export const TableTrackOverridesSchema = array(TableTrackOverrideSchema)
  .superRefine((overrides, context) => {
    const indexes = new Set<number>();
    overrides.forEach((override, index) => {
      if (indexes.has(override.index)) {
        context.addIssue({
          code: 'custom',
          path: [index, 'index'],
          message: `duplicate Table track override index ${override.index}`,
        });
      }

      indexes.add(override.index);
    });
  })
  .describe('Sparse Table track-size overrides with unique canonical indexes.');

/** 表格轨道与边框布局配置 */
export const TableLayoutSchema = strictObject({
  columnSize: TableTrackSizeSchema.optional().describe('Default column track size. Omitted fields use fixed 120.'),
  rowSize: TableTrackSizeSchema.optional().describe('Default body row track size. Omitted fields use fixed 32.'),
  headerRowSize: TableTrackSizeSchema.optional().describe(
    'Default column-header row size. Omitted fields use the resolved rowSize.',
  ),
  columns: TableTrackOverridesSchema.optional().describe('Sparse canonical column-size overrides.'),
  rows: TableTrackOverridesSchema.optional().describe('Sparse canonical row-size overrides.'),
  columnGap: NonNegativeNumberSchema.optional().describe(
    'Nonnegative finite gap between adjacent columns. Omitted fields use 0.',
  ),
  rowGap: NonNegativeNumberSchema.optional().describe(
    'Nonnegative finite gap between adjacent rows. Omitted fields use 0.',
  ),
  borders: TableBordersSchema.optional().describe('Optional Table border topology and defaults.'),
}).describe('Table track sizing, gaps, and border layout options without materialized defaults.');

/** 固定轨道尺寸 IR */
export type IRTableFixedTrackSize = ZodInfer<typeof TableFixedTrackSizeSchema>;

/** 自适应轨道尺寸 IR */
export type IRTableAutoTrackSize = ZodInfer<typeof TableAutoTrackSizeSchema>;

/** 弹性比例轨道尺寸 IR */
export type IRTableFractionTrackSize = ZodInfer<typeof TableFractionTrackSizeSchema>;

/** 上下界约束轨道尺寸 IR */
export type IRTableMinmaxTrackSize = ZodInfer<typeof TableMinmaxTrackSizeSchema>;

/** 表格轨道尺寸 IR */
export type IRTableTrackSize = ZodInfer<typeof TableTrackSizeSchema>;

/** 按规范下标指定的单轨道尺寸覆盖 IR */
export type IRTableTrackOverride = ZodInfer<typeof TableTrackOverrideSchema>;

/** 稀疏轨道尺寸覆盖列表 IR */
export type IRTableTrackOverrides = ZodInfer<typeof TableTrackOverridesSchema>;

/** 表格轨道与边框布局 IR */
export type IRTableLayout = ZodInfer<typeof TableLayoutSchema>;
