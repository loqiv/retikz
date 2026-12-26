import { NonBlankStringSchema } from '@retikz/foundation';
import {
  CustomScaleSchema,
  DivergingColorScaleSchema,
  LinearScaleSchema,
  OrdinalScaleSchema,
  QuantileColorScaleSchema,
  QuantizeColorScaleSchema,
  SequentialColorScaleSchema,
  SqrtScaleSchema,
  ThresholdColorScaleSchema,
} from '@retikz/plot';
import { union } from 'zod';

import {
  createChartAggregateMappingSchema,
  createChartDirectMappingSchema,
  createChartScaleBindingSchema,
} from '../../_chart/schemas';

/** 点图颜色通道比例尺操作 */
const PointColorScaleOperationSchema = union([
  OrdinalScaleSchema,
  SequentialColorScaleSchema,
  DivergingColorScaleSchema,
  QuantizeColorScaleSchema,
  ThresholdColorScaleSchema,
  QuantileColorScaleSchema,
  CustomScaleSchema,
]).describe('Point color scale operation');

/** 点图颜色通道比例尺绑定 */
export const PointColorScaleBindingSchema = createChartScaleBindingSchema(PointColorScaleOperationSchema);

/** 点图尺寸通道平方根比例尺绑定 */
export const PointSizeScaleBindingSchema = createChartScaleBindingSchema(SqrtScaleSchema);

/** 点图透明度通道线性比例尺绑定 */
export const PointOpacityScaleBindingSchema = createChartScaleBindingSchema(LinearScaleSchema);

/** 点图颜色通道字段映射 */
export const PointColorEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(PointColorScaleBindingSchema),
  createChartAggregateMappingSchema(PointColorScaleBindingSchema),
]).describe('Point color field mapping');

/** 点图尺寸通道字段映射 */
export const PointSizeEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(PointSizeScaleBindingSchema),
  createChartAggregateMappingSchema(PointSizeScaleBindingSchema),
]).describe('Point size field mapping');

/** 点图透明度通道字段映射 */
export const PointOpacityEncodingSchema = union([
  NonBlankStringSchema,
  createChartDirectMappingSchema(PointOpacityScaleBindingSchema),
  createChartAggregateMappingSchema(PointOpacityScaleBindingSchema),
]).describe('Point opacity field mapping');

/** 点图形状通道字段映射 */
export const PointShapeEncodingSchema = union([NonBlankStringSchema, createChartDirectMappingSchema()]).describe(
  'Point shape field mapping',
);
