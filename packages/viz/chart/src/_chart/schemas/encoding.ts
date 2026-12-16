import { DataScalarReducerOperationSchema } from '@retikz/data';
import { NonBlankStringSchema } from '@retikz/foundation';
import type { IRPlotScaleOperation } from '@retikz/plot';
import type { ZodObject, ZodOptional, ZodType } from 'zod';
import { strictObject, union } from 'zod';

/**
 * 创建接受已有比例尺引用或比例尺操作声明的校验 schema
 * @template TOperationSchema 校验内联比例尺操作的 schema 类型
 * @param operationSchema 校验内联比例尺操作的 schema
 * @returns 联合 `{ reference }` 与 `{ operation }` 的严格对象 schema
 */
export const createChartScaleBindingSchema = <TOperationSchema extends ZodType<IRPlotScaleOperation, unknown>>(
  operationSchema: TOperationSchema,
) =>
  union([
    strictObject({
      reference: NonBlankStringSchema.describe('Existing named Plot scale'),
    }),
    strictObject({
      operation: operationSchema.describe('Authored named Plot scale operation'),
    }),
  ]).describe('Named Plot scale operation or reference');

/**
 * 创建直接绑定已有字段的映射 schema（无比例尺绑定）
 * @returns 直接字段映射的严格对象 schema
 */
export function createChartDirectMappingSchema(): ZodObject<{
  field: typeof NonBlankStringSchema;
}>;
/**
 * 创建直接绑定已有字段的映射 schema，允许声明可选的 `scale` 绑定
 * @template TScaleSchema 比例尺绑定校验 schema 类型
 * @param scaleSchema 比例尺绑定校验 schema
 * @returns 直接字段映射的严格对象 schema
 */
export function createChartDirectMappingSchema<TScaleSchema extends ZodType>(
  scaleSchema: TScaleSchema,
): ZodObject<{
  field: typeof NonBlankStringSchema;
  scale: ZodOptional<TScaleSchema>;
}>;
export function createChartDirectMappingSchema(scaleSchema?: ZodType) {
  const field = NonBlankStringSchema.describe('Existing field bound directly to this encoding slot');
  return (
    scaleSchema === undefined ? strictObject({ field }) : strictObject({ field, scale: scaleSchema.optional() })
  ).describe('Direct Chart field mapping');
}

/**
 * 创建绑定单值聚合结果的映射 schema（无比例尺绑定）
 * @returns 聚合字段映射的严格对象 schema
 */
export function createChartAggregateMappingSchema(): ZodObject<{
  aggregate: typeof DataScalarReducerOperationSchema;
}>;
/**
 * 创建绑定单值聚合结果的映射 schema，允许声明可选的 `scale` 绑定
 * @template TScaleSchema 比例尺绑定校验 schema 类型
 * @param scaleSchema 比例尺绑定校验 schema
 * @returns 聚合字段映射的严格对象 schema
 */
export function createChartAggregateMappingSchema<TScaleSchema extends ZodType>(
  scaleSchema: TScaleSchema,
): ZodObject<{
  aggregate: typeof DataScalarReducerOperationSchema;
  scale: ZodOptional<TScaleSchema>;
}>;
export function createChartAggregateMappingSchema(scaleSchema?: ZodType) {
  const aggregate = DataScalarReducerOperationSchema.describe('Single-scalar aggregate operation');
  return (
    scaleSchema === undefined ? strictObject({ aggregate }) : strictObject({ aggregate, scale: scaleSchema.optional() })
  ).describe('Aggregate Chart field mapping');
}
