import { LabelVisualStyleSchema, TextBlockSchema } from '@retikz/core';
import type { ValueOf } from '@retikz/foundation';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, boolean, enum as zodEnum, literal, number, strictObject, union } from 'zod';

import { PlotCoordinateOperationSchema } from '../coordinate';
import { CoordinateArrangementKind, PlotPartitionScalarSchema, ViewResolveSchema, ViewSpacingSchema } from './_shared';

const facetDimensionError = { path: ['row'], error: 'facet grid requires at least one of row or column' };

/** 分面空面板生成策略 */
export const FacetEmptyPolicy = {
  /** 只生成至少包含一行数据的面板 */
  Drop: 'drop',
  /** 生成所有 row x column 面板组合 */
  Show: 'show',
} as const;

/** 分面空面板生成策略取值 */
export type FacetEmptyPolicy = ValueOf<typeof FacetEmptyPolicy>;

const hasFacetDimension = (facet: ZodInfer<typeof PlotFacetConfigurationBaseSchema>): boolean =>
  facet.row !== undefined || facet.column !== undefined;

const PlotPartitionLabelOverrideSchema = strictObject({
  value: PlotPartitionScalarSchema.describe('Partition value whose generated label is overridden'),
  label: TextBlockSchema.describe('Display text block used for this partition value'),
}).describe('Display label override for one partition value');

const FacetHeaderLabelSchema = strictObject({
  ...LabelVisualStyleSchema.shape,
  rotate: number().optional().describe('Facet label rotation in degrees around the label center'),
}).describe('Facet header label text style');

const FacetHeaderLabelValueSchema = union([boolean(), FacetHeaderLabelSchema]).describe(
  'Facet label visibility or text style',
);

const FacetHeaderSchema = strictObject({
  row: FacetHeaderLabelValueSchema.optional().describe('Whether generated row labels are visible or styled'),
  column: FacetHeaderLabelValueSchema.optional().describe('Whether generated column labels are visible or styled'),
}).describe('Facet header visibility and text style');

/** 校验按字段划分数据的分区维度及其顺序、标签 */
export const PlotPartitionDimensionSchema = strictObject({
  field: NonBlankStringSchema.describe('Data field path used to partition rows'),
  order: array(PlotPartitionScalarSchema)
    .optional()
    .describe('Explicit order for present partition values; other present values follow in first-seen order'),
  labels: array(PlotPartitionLabelOverrideSchema)
    .optional()
    .describe('Optional display labels for partition values; unmatched values fall back to String(value)'),
}).describe('Plot data partition dimension');

/** 校验一个或多个数据分区维度 */
export const PlotPartitionDimensionsSchema = union([
  PlotPartitionDimensionSchema,
  array(PlotPartitionDimensionSchema).min(1),
]).describe('One or more Plot partition dimensions');

/** 校验分面空值、标题、解析与间距选项，不包含排列身份或分区维度 */
export const PlotFacetOptionsSchema = strictObject({
  empty: zodEnum(FacetEmptyPolicy)
    .optional()
    .describe('Empty-panel policy; omit to drop row/column combinations that have no rows'),
  header: FacetHeaderSchema.optional().describe('Facet row and column label visibility'),
  resolve: ViewResolveSchema.optional().describe('Facet-local scale, axis, and grid resolution policy'),
  spacing: ViewSpacingSchema.optional().describe('Facet-local spacing override'),
}).describe('Facet options without arrangement identity or partition dimensions');

const PlotFacetConfigurationBaseSchema = strictObject({
  id: NonBlankStringSchema.describe('Stable facet id used to derive panel view ids and provenance'),
  row: PlotPartitionDimensionsSchema.optional().describe(
    'Facet row dimension or ordered row-dimension hierarchy; omit for a one-dimensional column facet',
  ),
  column: PlotPartitionDimensionsSchema.optional().describe(
    'Facet column dimension or ordered column-dimension hierarchy; omit for a one-dimensional row facet',
  ),
  ...PlotFacetOptionsSchema.shape,
});

/** 校验 Plot 与上层分面编写入口共用的可序列化事实 */
export const PlotFacetConfigurationSchema = PlotFacetConfigurationBaseSchema.refine(
  hasFacetDimension,
  facetDimensionError,
).describe('JSON-safe authored facts shared by Plot and higher-level facet authoring');

/** 校验从数据行派生面板坐标视图的分面排列 */
export const FacetArrangementSchema = strictObject({
  kind: literal(CoordinateArrangementKind.Facet).describe('Arrangement discriminator: data-driven facet panels'),
  ...PlotFacetConfigurationBaseSchema.shape,
  view: NonBlankStringSchema.describe('Template coordinate view used by generated facet panels'),
  coordinate: PlotCoordinateOperationSchema.optional().describe(
    'Coordinate operation used by every generated panel; omit to inherit the template view coordinate',
  ),
  viewIdTemplate: NonBlankStringSchema.optional().describe(
    'Panel view id template supporting {arrangement}, {row}, {column}, and {panel} placeholders',
  ),
})
  .refine(hasFacetDimension, facetDimensionError)
  .describe('Facet arrangement that derives panel coordinate views from data rows');

/** Plot 数据分区维度的字段、顺序与标签配置 */
export type IRPlotPartitionDimension = ZodInfer<typeof PlotPartitionDimensionSchema>;

/** Plot 与高层图表共用的可序列化分面配置 */
export type IRPlotFacetConfiguration = ZodInfer<typeof PlotFacetConfigurationSchema>;

/** 不含排列身份与分区维度的分面选项 */
export type IRPlotFacetOptions = ZodInfer<typeof PlotFacetOptionsSchema>;
