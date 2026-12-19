import type { ValueOf } from '@retikz/foundation';
import { createOpenStringSchema, JsonValueSchema } from '@retikz/foundation';
import type { input as ZodInput } from 'zod';
import { discriminatedUnion, literal, looseObject, number, strictObject, union } from 'zod';

/** 内置回归拟合方法标识；实际可用方法由当前注册表决定 */
export const BuiltinDataRegressionMethod = {
  /** 线性拟合 */
  Linear: 'linear',
  /** 二次多项式拟合 */
  Quadratic: 'quadratic',
  /** 指定阶数的多项式拟合 */
  Polynomial: 'polynomial',
  /** 对数拟合 */
  Logarithmic: 'logarithmic',
  /** 指数拟合 */
  Exponential: 'exponential',
  /** 幂函数拟合 */
  Power: 'power',
} as const;

/** 内置回归拟合方法取值 */
export type BuiltinDataRegressionMethod = ValueOf<typeof BuiltinDataRegressionMethod>;

/** 内置回归方法保留标识集合，用于拦截自定义回归与内置名称冲突 */
const RESERVED_REGRESSION_METHODS = new Set<string>(Object.values(BuiltinDataRegressionMethod));

/** 内置回归方法的精确参数 Schema 集合 */
export const BUILTIN_REGRESSION_METHOD_SCHEMAS = Object.freeze({
  Linear: strictObject({ kind: literal(BuiltinDataRegressionMethod.Linear) }),
  Quadratic: strictObject({ kind: literal(BuiltinDataRegressionMethod.Quadratic) }),
  Polynomial: strictObject({
    kind: literal(BuiltinDataRegressionMethod.Polynomial),
    order: number().int().min(2).max(6).optional().describe('Polynomial degree; default 3'),
  }),
  Logarithmic: strictObject({ kind: literal(BuiltinDataRegressionMethod.Logarithmic) }),
  Exponential: strictObject({ kind: literal(BuiltinDataRegressionMethod.Exponential) }),
  Power: strictObject({ kind: literal(BuiltinDataRegressionMethod.Power) }),
});

/** 全部内置回归方法的精确判别联合 Schema */
const BuiltinRegressionMethodSchema = discriminatedUnion('kind', [
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Linear,
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Quadratic,
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Polynomial,
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Logarithmic,
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Exponential,
  BUILTIN_REGRESSION_METHOD_SCHEMAS.Power,
]).describe('Built-in regression method');

/** 自定义回归方法 Schema：禁止占用内置名称，允许附加 JSON 参数 */
const CustomRegressionMethodSchema = looseObject({
  kind: createOpenStringSchema(BuiltinDataRegressionMethod)
    .refine(methodKind => !RESERVED_REGRESSION_METHODS.has(methodKind), {
      message: 'custom regression kind must not collide with a built-in regression kind',
    })
    .describe('Discriminator: custom regression method kind'),
})
  .catchall(JsonValueSchema)
  .describe('Custom regression method with JSON parameters');

/** 校验可序列化的回归方法声明：内置方法精确校验参数，自定义方法校验保留字与 JSON 参数 */
export const DataRegressionMethodSchema = union([BuiltinRegressionMethodSchema, CustomRegressionMethodSchema]).describe(
  'Regression method with JSON parameters',
);

/** 可序列化的回归拟合方法声明 IR */
export type IRDataRegressionMethod = ZodInput<typeof DataRegressionMethodSchema>;
