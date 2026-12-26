import type { ValueOf } from '@retikz/foundation';
import {
  createOpenStringSchema,
  isRecord,
  JsonValueSchema,
  NonBlankStringSchema,
  NonNegativeNumberSchema,
  NormalizedFractionSchema,
} from '@retikz/foundation';
import type { infer as ZodInfer } from 'zod';
import { array, discriminatedUnion, literal, looseObject, strictObject, union } from 'zod';

/** 内置统计 reducer operation kind 关键字 */
export const BuiltinReducerOperationKind = {
  /** 统计组内行数 */
  Count: 'count',
  /** 对数值字段求和 */
  Sum: 'sum',
  /** 对数值字段求算术平均值 */
  Mean: 'mean',
  /** 对数值字段求中位数 */
  Median: 'median',
  /** 对数值字段求最小值 */
  Min: 'min',
  /** 对数值字段求最大值 */
  Max: 'max',
  /** 对数值字段求最小值和最大值区间 */
  Extent: 'extent',
  /** 对数值字段求指定分位数 */
  Quantile: 'quantile',
  /** 对数值字段求分位区间 */
  QuantileBand: 'quantile-band',
} as const;

/** 内置统计 reducer operation kind 取值 */
export type BuiltinReducerOperationKind = ValueOf<typeof BuiltinReducerOperationKind>;

/** 内置统计归约保留 `kind` 集合，用于拦截自定义归约占用内置名称 */
const RESERVED_REDUCER_OPERATION_KINDS: ReadonlySet<string> = new Set(Object.values(BuiltinReducerOperationKind));

/** `quantile-band` 归约的可选标量输出键名列表 */
const QUANTILE_BAND_OPTIONAL_OUTPUT_KEYS = [
  'spread',
  'lowerFence',
  'upperFence',
  'whiskerMin',
  'whiskerMax',
  'min',
  'max',
  'count',
] as const;

/** 生成读取单个数值字段并输出单个标量字段的归约参数 Schema */
const createFieldReducerOperationSchema = <TKind extends string>(kind: TKind) =>
  strictObject({
    kind: literal(kind).describe('Discriminator: numeric reducer'),
    field: NonBlankStringSchema.describe('Numeric source field'),
    as: NonBlankStringSchema.describe('Output field'),
  }).describe('Field reducer operation');

/** 列出 reducer operation 静态声明的输出字段及其 schema path；对嵌套对象与数组做轻量守卫以避免 Zod v4 `superRefine` 路径抛错 */
export const reducerOutputFieldsOf = (operation: IRDataReducerOperation): Array<ReducerOutputField> => {
  if (operation.kind === BuiltinReducerOperationKind.Extent) {
    const outputs = 'as' in operation ? operation.as : undefined;
    if (!isRecord(outputs)) return [];
    const fields: Array<ReducerOutputField> = [];
    if (typeof outputs.min === 'string') fields.push({ field: outputs.min, path: ['as', 'min'] });
    if (typeof outputs.max === 'string') fields.push({ field: outputs.max, path: ['as', 'max'] });
    return fields;
  }

  if (operation.kind !== BuiltinReducerOperationKind.QuantileBand) {
    return 'as' in operation && typeof operation.as === 'string' ? [{ field: operation.as, path: ['as'] }] : [];
  }

  const outputs = 'outputs' in operation ? operation.outputs : undefined;
  if (!isRecord(outputs)) return [];

  const fields: Array<ReducerOutputField> = [];
  if (typeof outputs.lower === 'string') fields.push({ field: outputs.lower, path: ['outputs', 'lower'] });
  if (typeof outputs.upper === 'string') fields.push({ field: outputs.upper, path: ['outputs', 'upper'] });

  if (Array.isArray(outputs.points)) {
    for (let pointIndex = 0; pointIndex < outputs.points.length; pointIndex += 1) {
      const point: unknown = outputs.points[pointIndex];
      if (isRecord(point) && typeof point.as === 'string') {
        fields.push({ field: point.as, path: ['outputs', 'points', pointIndex, 'as'] });
      }
    }
  }

  for (const key of QUANTILE_BAND_OPTIONAL_OUTPUT_KEYS) {
    const field = outputs[key];
    if (typeof field === 'string') fields.push({ field, path: ['outputs', key] });
  }

  return fields;
};

/** 计数归约操作配置 */
const CountReducerOperationSchema = strictObject({
  kind: literal(BuiltinReducerOperationKind.Count).describe('Discriminator: count reducer'),
  as: NonBlankStringSchema.describe('Output field'),
}).describe('Count reducer operation');

/** 极值归约输出字段映射 */
const ExtentReducerOutputsSchema = strictObject({
  min: NonBlankStringSchema.describe('Minimum output field'),
  max: NonBlankStringSchema.describe('Maximum output field'),
})
  .refine(outputs => outputs.min !== outputs.max, {
    message: 'extent output fields must be distinct',
    path: ['max'],
  })
  .describe('Extent output field mapping');

/** 极值归约操作配置 */
const ExtentReducerOperationSchema = strictObject({
  kind: literal(BuiltinReducerOperationKind.Extent).describe('Discriminator: extent reducer'),
  field: NonBlankStringSchema.describe('Numeric source field'),
  as: ExtentReducerOutputsSchema.describe('Distinct minimum and maximum output field names'),
}).describe('Extent reducer operation');

/** 分位数归约操作配置 */
const QuantileReducerOperationSchema = strictObject({
  kind: literal(BuiltinReducerOperationKind.Quantile).describe('Discriminator: quantile reducer'),
  field: NonBlankStringSchema.describe('Numeric source field'),
  p: NormalizedFractionSchema.describe('Quantile probability'),
  as: NonBlankStringSchema.describe('Output field'),
}).describe('Quantile reducer operation');

/** 分位区间额外分位点输出配置 */
export const QuantileBandPointOutputSchema = strictObject({
  p: NormalizedFractionSchema.describe('Quantile probability'),
  as: NonBlankStringSchema.describe('Output field'),
}).describe('Quantile-band point output');

/** 分位区间须线计算策略 */
export const QuantileBandWhiskerSchema = discriminatedUnion('kind', [
  strictObject({
    kind: literal('minMax').describe('Discriminator: min/max whiskers'),
  }).describe('Min/max whisker strategy'),
  strictObject({
    kind: literal('spread').describe('Discriminator: spread fences'),
    factor: NonNegativeNumberSchema.optional().describe('Spread multiplier; default 1.5'),
  }).describe('Spread fence whisker strategy'),
]).describe(
  'How to compute whisker endpoints. To emit them as columns, name the two outputs in outputs.whiskerMin and outputs.whiskerMax.',
);

/** 分位区间输出字段映射 */
export const QuantileBandOutputsSchema = strictObject({
  lower: NonBlankStringSchema.describe('Lower boundary output field'),
  upper: NonBlankStringSchema.describe('Upper boundary output field'),
  points: array(QuantileBandPointOutputSchema).min(1).optional().describe('Additional quantile point outputs'),
  spread: NonBlankStringSchema.optional().describe('Spread output field'),
  lowerFence: NonBlankStringSchema.optional().describe('Lower fence output field'),
  upperFence: NonBlankStringSchema.optional().describe('Upper fence output field'),
  whiskerMin: NonBlankStringSchema.optional().describe('Lower whisker output field'),
  whiskerMax: NonBlankStringSchema.optional().describe('Upper whisker output field'),
  min: NonBlankStringSchema.optional().describe('Minimum output field'),
  max: NonBlankStringSchema.optional().describe('Maximum output field'),
  count: NonBlankStringSchema.optional().describe('Count output field'),
})
  .superRefine((outputs, ctx) => {
    const seen = new Set<string>();

    const addField = (field: string, path: Array<string | number>): void => {
      if (seen.has(field)) {
        ctx.addIssue({
          code: 'custom',
          path,
          message: `duplicate quantile-band output field "${field}"`,
        });
      }

      seen.add(field);
    };

    addField(outputs.lower, ['lower']);
    addField(outputs.upper, ['upper']);
    outputs.points?.forEach((point, index) => addField(point.as, ['points', index, 'as']));

    for (const key of QUANTILE_BAND_OPTIONAL_OUTPUT_KEYS) {
      const field = outputs[key];
      if (field !== undefined) addField(field, [key]);
    }
  })
  .describe('Quantile-band output field mapping');

/** 分位区间归约操作配置 */
export const QuantileBandReducerOperationSchema = strictObject({
  kind: literal(BuiltinReducerOperationKind.QuantileBand).describe('Discriminator: quantile-band reducer'),
  field: NonBlankStringSchema.describe('Numeric source field'),
  lowerP: NormalizedFractionSchema.describe('Lower quantile probability'),
  upperP: NormalizedFractionSchema.describe('Upper quantile probability'),
  outputs: QuantileBandOutputsSchema.describe('Output field names'),
  whisker: QuantileBandWhiskerSchema.optional().describe('Whisker strategy'),
})
  .superRefine((operation, ctx) => {
    if (operation.lowerP >= operation.upperP) {
      ctx.addIssue({
        code: 'custom',
        path: ['lowerP'],
        message: 'lowerP must be less than upperP',
      });
    }
    if (operation.whisker === undefined) {
      for (const key of ['whiskerMin', 'whiskerMax'] as const) {
        if (operation.outputs[key] !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['outputs', key],
            message: `quantile-band output "${key}" requires a whisker strategy`,
          });
        }
      }
    }
    if (operation.whisker?.kind !== 'spread') {
      for (const key of ['lowerFence', 'upperFence'] as const) {
        if (operation.outputs[key] !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['outputs', key],
            message: `quantile-band output "${key}" requires whisker kind "spread"`,
          });
        }
      }
    }
  })
  .describe('Quantile-band reducer operation');

/** 内置归约操作 Schema 单一真源，供联合 Schema 与内置语义定义共用 */
export const BUILTIN_REDUCER_OPERATION_SCHEMAS = Object.freeze({
  Count: CountReducerOperationSchema,
  Sum: createFieldReducerOperationSchema(BuiltinReducerOperationKind.Sum),
  Mean: createFieldReducerOperationSchema(BuiltinReducerOperationKind.Mean),
  Median: createFieldReducerOperationSchema(BuiltinReducerOperationKind.Median),
  Min: createFieldReducerOperationSchema(BuiltinReducerOperationKind.Min),
  Max: createFieldReducerOperationSchema(BuiltinReducerOperationKind.Max),
  Extent: ExtentReducerOperationSchema,
  Quantile: QuantileReducerOperationSchema,
  QuantileBand: QuantileBandReducerOperationSchema,
});

/** 自定义归约操作基础配置 */
const CustomReducerOperationObjectSchema = looseObject({
  kind: createOpenStringSchema(BuiltinReducerOperationKind)
    .refine(operationKind => !RESERVED_REDUCER_OPERATION_KINDS.has(operationKind), {
      message: 'custom reducer kind must not collide with a built-in reducer kind',
    })
    .describe('Discriminator: custom reducer kind'),
});

/** 自定义归约操作配置 */
const CustomReducerOperationSchema = CustomReducerOperationObjectSchema.catchall(JsonValueSchema).describe(
  'Custom reducer operation with JSON config',
);

/** 内置统计归约操作 */
const BuiltinReducerOperationSchema = union([
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Count,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Sum,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Mean,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Median,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Min,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Max,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Extent,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Quantile,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.QuantileBand,
]).describe('Built-in statistic reducer operation');

/** 统计归约操作配置 */
export const ReducerOperationSchema = union([BuiltinReducerOperationSchema, CustomReducerOperationSchema]).describe(
  'Built-in or custom reducer operation',
);

/** 单标量统计归约操作配置 */
export const DataScalarReducerOperationSchema = union([
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Count,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Sum,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Mean,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Median,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Min,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Max,
  BUILTIN_REDUCER_OPERATION_SCHEMAS.Quantile,
  CustomReducerOperationSchema,
]).describe('Single-scalar reducer candidate for compact field aggregation');

/** 统计归约指标列表 */
export const ReducerMetricsSchema = array(ReducerOperationSchema)
  .min(1)
  .superRefine((metrics, ctx) => {
    const seen = new Set<string>();

    for (let index = 0; index < metrics.length; index++) {
      for (const { field, path } of reducerOutputFieldsOf(metrics[index])) {
        if (seen.has(field)) {
          ctx.addIssue({
            code: 'custom',
            path: [index, ...path],
            message: `duplicate reducer output field "${field}"`,
          });
        }

        seen.add(field);
      }
    }
  })
  .describe('Reducer metrics with unique output fields');

/** 归约操作静态声明的输出字段及其在参数对象中的路径 */
type ReducerOutputField = {
  /** 输出字段名 */
  field: string;
  /** 字段名在 reducer operation 内的路径 */
  path: Array<string | number>;
};

/** reducer operation（统计规约子算子） */
export type IRDataReducerOperation = ZodInfer<typeof ReducerOperationSchema>;

/** 紧凑聚合可解析的单标量归约操作候选 IR；自定义项在运行时仍须由对应定义确认单标量输出能力 */
export type IRDataScalarReducerOperation = ZodInfer<typeof DataScalarReducerOperationSchema>;

/** reducer metrics 列表 */
export type IRDataReducerMetrics = ZodInfer<typeof ReducerMetricsSchema>;

/** quantile-band reducer operation（参数化分位区间规约） */
export type IRDataQuantileBandReducerOperation = ZodInfer<typeof QuantileBandReducerOperationSchema>;
