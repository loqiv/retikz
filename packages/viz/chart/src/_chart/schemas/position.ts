import { NonBlankStringSchema } from '@retikz/foundation';
import {
  BandScaleSchema,
  CustomScaleSchema,
  LinearScaleSchema,
  LogScaleSchema,
  PlotPartitionDimensionsSchema,
  PointScaleSchema,
  PowScaleSchema,
  RadialScaleSchema,
  SqrtScaleSchema,
  SymlogScaleSchema,
  TimeScaleSchema,
} from '@retikz/plot';
import type { infer as ZodInfer } from 'zod';
import { union, strictObject, boolean } from 'zod';

import {
  createChartAggregateMappingSchema,
  createChartDirectMappingSchema,
  createChartScaleBindingSchema,
} from './encoding';

/** Chart 位置通道允许使用的尺度 operation */
const ChartPositionScaleOperationSchema = union([
  LinearScaleSchema,
  BandScaleSchema,
  PointScaleSchema,
  TimeScaleSchema,
  LogScaleSchema,
  PowScaleSchema,
  SqrtScaleSchema,
  SymlogScaleSchema,
  RadialScaleSchema,
  CustomScaleSchema,
]).describe('Chart position scale operation');

/** Chart 位置通道的尺度绑定 */
export const ChartPositionScaleBindingSchema = createChartScaleBindingSchema(ChartPositionScaleOperationSchema);

/** Chart 分面维度字段映射 */
export const ChartPartitionEncodingSchema = union([NonBlankStringSchema, PlotPartitionDimensionsSchema]).describe(
  'Chart facet partition field mapping',
);

/** Chart 配方默认 guide（坐标轴、网格线、图例）的稀疏开关 schema */
export const ChartRecipeGuidesSchema = strictObject({
  axis: boolean().optional().describe('Whether the recipe generates default axis guides'),
  grid: boolean().optional().describe('Whether generated axis guides include grid lines'),
  legend: boolean().optional().describe('Whether the recipe generates default legend guides'),
}).describe('Sparse Chart recipe guide generation controls');

type IRChartPositionEncoding = ZodInfer<ReturnType<typeof createChartPositionEncodingSchema>>;

/** Chart 配方默认 guide 开关的 IR 类型 */
export type IRChartRecipeGuides = ZodInfer<typeof ChartRecipeGuidesSchema>;

/** 只比较有效的位置比例尺绑定，避免为 Zod v4 非中止的无效绑定追加端点不一致诊断 */
const positionScaleNameOf = (mapping: IRChartPositionEncoding): string | undefined => {
  if (typeof mapping === 'string' || mapping.scale === undefined) return undefined;
  const parsed = ChartPositionScaleBindingSchema.safeParse(mapping.scale);
  if (!parsed.success) return undefined;
  return 'reference' in parsed.data ? parsed.data.reference : parsed.data.operation.name;
};

/**
 * 创建指定 chartType 的位置通道（`x` 或 `y`）字段映射 schema，支持字段名简写、直接映射与聚合映射
 * @param role 位置通道角色
 * @param chartType 用于错误提示与描述的图表名称
 * @returns 位置通道字段映射的联合 schema
 */
export const createChartPositionEncodingSchema = (role: 'x' | 'y', chartType: string) =>
  union([
    NonBlankStringSchema,
    createChartDirectMappingSchema(ChartPositionScaleBindingSchema),
    createChartAggregateMappingSchema(ChartPositionScaleBindingSchema),
  ]).describe(`${chartType} ${role} field mapping`);

/** 判定分面选项是否同时指定了至少一个分面维度 */
export const hasValidChartFacet = (encodings: { row?: unknown; column?: unknown; facet?: unknown }): boolean =>
  encodings.facet === undefined || encodings.row !== undefined || encodings.column !== undefined;

/** 为缺少维度的分面选项标明所属图表和字段 */
export const chartFacetError = (chartType: string) => ({
  path: ['facet'],
  message: `${chartType} facet options require row or column encoding`,
});

/** 两端都显式绑定比例尺时，要求它们引用同一名称 */
export const hasMatchingEndpointScales = (start: IRChartPositionEncoding, end: IRChartPositionEncoding): boolean => {
  const first = positionScaleNameOf(start);
  if (first === undefined) return true;
  const last = positionScaleNameOf(end);
  return last === undefined || first === last;
};
