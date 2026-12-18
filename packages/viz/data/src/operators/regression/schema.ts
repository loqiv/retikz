import type { ValueOf } from '@retikz/foundation';
import { createOpenStringSchema, JsonValueSchema } from '@retikz/foundation';
import type { input as ZodInput } from 'zod';
import { literal, looseObject, number, strictObject } from 'zod';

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

/** 内置回归方法的精确参数 Schema 集合 */
export const BUILTIN_REGRESSION_METHOD_SCHEMAS = Object.freeze({
  Linear: strictObject({ kind: literal(BuiltinDataRegressionMethod.Linear) }),
  Quadratic: strictObject({ kind: literal(BuiltinDataRegressionMethod.Quadratic) }),
  Polynomial: strictObject({
    kind: literal(BuiltinDataRegressionMethod.Polynomial),
    order: number().int().min(2).max(6).default(3).describe('Polynomial degree'),
  }),
  Logarithmic: strictObject({ kind: literal(BuiltinDataRegressionMethod.Logarithmic) }),
  Exponential: strictObject({ kind: literal(BuiltinDataRegressionMethod.Exponential) }),
  Power: strictObject({ kind: literal(BuiltinDataRegressionMethod.Power) }),
});

/** 校验可序列化的回归方法声明，具体参数由命中的方法定义进一步校验 */
export const DataRegressionMethodSchema = looseObject({
  kind: createOpenStringSchema(BuiltinDataRegressionMethod).describe('Registered regression method kind'),
})
  .catchall(JsonValueSchema)
  .describe('Regression method with JSON parameters');

/** 可序列化的回归拟合方法声明 IR */
export type IRDataRegressionMethod = ZodInput<typeof DataRegressionMethodSchema>;
