import { createOpenStringSchema, JsonValueSchema, NonBlankStringSchema } from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { discriminatedUnion, record, strictObject, string, union, enum as zodEnum } from 'zod';

import { AnnotateTransformSchema, SummarizeTransformSchema } from './aggregation/schema';
import { BuiltinDataTransform } from './constants';
import {
  DeriveIntervalTransformSchema,
  JitterTransformSchema,
  NormalizeTransformSchema,
  StackTransformSchema,
} from './derivation/schema';
import { BinTransformSchema, DensityTransformSchema } from './distribution/schema';
import { RelateTransformSchema } from './relation/schema';
import { SelectTransformSchema, SortTransformSchema } from './row/schema';
import { SmoothTransformSchema } from './trend/schema';

/** 校验按 kind 区分的内置数据变换操作 */
export const BuiltinTransformSchema = discriminatedUnion('kind', [
  SortTransformSchema,
  SummarizeTransformSchema,
  SelectTransformSchema,
  AnnotateTransformSchema,
  StackTransformSchema,
  BinTransformSchema,
  NormalizeTransformSchema,
  DeriveIntervalTransformSchema,
  RelateTransformSchema,
  JitterTransformSchema,
  DensityTransformSchema,
  SmoothTransformSchema,
]).describe('Built-in data transform operation');

/** 内置变换保留 `kind` 集合，用于拦截自定义变换占用内置名称 */
const BUILTIN_TRANSFORM_KINDS: ReadonlySet<string> = new Set(Object.values(BuiltinDataTransform));

/** 校验带 JSON 参数的自定义数据变换操作 */
export const CustomDataTransformSchema = strictObject({
  kind: createOpenStringSchema(BuiltinDataTransform)
    .refine(kind => !BUILTIN_TRANSFORM_KINDS.has(kind), {
      message: 'custom transform kind must not collide with a built-in transform kind',
    })
    .describe('Discriminator: custom transform kind'),
  params: record(string(), JsonValueSchema).describe('JSON object containing custom transform parameters'),
}).describe('Custom transform operation with JSON parameters');

/** 校验内置或自定义的数据变换声明 */
export const DataTransformSchema = union([BuiltinTransformSchema, CustomDataTransformSchema]).describe(
  'One row transformation. In summarize, select and annotate, groupBy names the independent group keys. Summarize emits metric rows; select keeps only chosen rows; annotate keeps every row, including unselected ones, and broadcasts metrics or a representative’s value or rank through selectors. Use select.params.selector for a custom row selector; its kind is not a transform kind.',
);

/** 校验数据变换的稀疏执行策略，继承完成后缺省回落至内置模式 */
export const DataExecutionSchema = strictObject({
  mode: zodEnum(['builtin', 'external', 'hybrid']).optional().describe('Stage execution policy after inheritance'),
  external: NonBlankStringSchema.optional().describe('Named runtime external provider'),
}).describe('Sparse data execution configuration');

/** 校验包含变换操作与可选执行策略的独立声明包装 */
export const DataTransformDeclarationSchema = strictObject({
  operation: DataTransformSchema.describe('Data operation independent of execution policy'),
  dataExecution: DataExecutionSchema.optional().describe('Execution overrides for this declaration'),
}).describe('Data transform declaration with optional execution policy');

/** 内置数据变换操作联合 IR */
export type IRDataBuiltinTransform = ZodInfer<typeof BuiltinTransformSchema>;

/** 数据变换操作声明 IR，包含内置变换与自定义注册变换 */
export type IRDataTransform = ZodInfer<typeof DataTransformSchema>;

/** 数据变换执行策略配置 IR */
export type IRDataExecution = ZodInfer<typeof DataExecutionSchema>;

/** 带可选执行策略的数据变换声明 IR */
export type IRDataTransformDeclaration = ZodInfer<typeof DataTransformDeclarationSchema>;
