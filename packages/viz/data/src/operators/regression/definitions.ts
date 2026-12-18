import { RetikzDataError, RetikzDataErrorCode } from '../../error';
import { autoRegressionDefinition, autoRegressionImplementation } from './auto';
import type {
  AnyDataRegressionDefinition,
  AnySynchronousDataRegressionImplementation,
  DataRegressionPair,
} from './contract';
import { defineDataRegression, defineDataRegressionImplementation } from './contract';
import { assertPositiveDomain, fitPolynomial, linearModel } from './models';
import type { IRDataRegressionMethod } from './schema';
import { BUILTIN_REGRESSION_METHOD_SCHEMAS, BuiltinDataRegressionMethod } from './schema';

/** 要求采样预测区间左端点严格大于 0，供对数回归与幂函数回归共用 */
const assertPositiveExtent = (_operation: IRDataRegressionMethod, extent: readonly [number, number]): void => {
  if (extent[0] <= 0)
    throw new RetikzDataError('data: regression sampling extent requires positive x values', {
      code: RetikzDataErrorCode.RegressionNotApplicable,
    });
};

/** 对观测点的自变量 `x` 取自然对数以复用线性拟合；模型预测函数仍在原始 `x` 空间求值 */
const logarithmicPairs = (pairs: ReadonlyArray<DataRegressionPair>) =>
  pairs.map(pair => ({ x: Math.log(pair.x), y: pair.y }));

/** 线性回归（`linear`）语义定义 */
const linearRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Linear,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Linear,
});

/** 线性回归内置实现：拟合 `y = a + b·x` */
const linearRegressionImplementation = defineDataRegressionImplementation({
  definition: linearRegressionDefinition,
  fit: (pairs, method) => linearModel(pairs, method, ({ intercept, slope }, x) => intercept + slope * x),
});

/** 二次多项式回归（`quadratic`）语义定义 */
const quadraticRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Quadratic,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Quadratic,
});

/** 二次多项式回归内置实现：按 2 阶多项式最小二乘拟合 */
const quadraticRegressionImplementation = defineDataRegressionImplementation({
  definition: quadraticRegressionDefinition,
  fit: (pairs, method) => fitPolynomial(pairs, 2, method),
});

/** 任意阶多项式回归（`polynomial`）语义定义 */
const polynomialRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Polynomial,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Polynomial,
});

/** 多项式回归内置实现：按 `method.order` 阶数执行最小二乘拟合 */
const polynomialRegressionImplementation = defineDataRegressionImplementation({
  definition: polynomialRegressionDefinition,
  fit: (pairs, method) => fitPolynomial(pairs, method.order, method),
});

/** 对数回归（`logarithmic`）语义定义，要求预测区间 `x > 0` */
const logarithmicRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Logarithmic,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Logarithmic,
  assertExtent: assertPositiveExtent,
});

/** 对数回归内置实现：校验 `x > 0` 后拟合 `y = a + b·ln(x)` */
const logarithmicRegressionImplementation = defineDataRegressionImplementation({
  definition: logarithmicRegressionDefinition,
  fit: (pairs, method) => {
    assertPositiveDomain(pairs, method, 'x');
    return linearModel(logarithmicPairs(pairs), method, ({ intercept, slope }, x) => intercept + slope * Math.log(x));
  },
});

/** 指数回归（`exponential`）语义定义 */
const exponentialRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Exponential,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Exponential,
});

/** 指数回归内置实现：校验 `y > 0` 后对 `ln(y)` 做线性拟合，预测时再取指数还原 */
const exponentialRegressionImplementation = defineDataRegressionImplementation({
  definition: exponentialRegressionDefinition,
  fit: (pairs, method) => {
    assertPositiveDomain(pairs, method, 'y');
    return linearModel(
      pairs.map(pair => ({ x: pair.x, y: Math.log(pair.y) })),
      method,
      ({ intercept, slope }, x) => Math.exp(intercept + slope * x),
    );
  },
});

/** 幂函数回归（`power`）语义定义，要求预测区间 `x > 0` */
const powerRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Power,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Power,
  assertExtent: assertPositiveExtent,
});

/** 幂函数回归内置实现：校验 `x > 0` 且 `y > 0` 后对 `ln(x)` 与 `ln(y)` 做线性拟合，预测时取指数还原 */
const powerRegressionImplementation = defineDataRegressionImplementation({
  definition: powerRegressionDefinition,
  fit: (pairs, method) => {
    assertPositiveDomain(pairs, method, 'x/y');
    return linearModel(
      pairs.map(pair => ({ x: Math.log(pair.x), y: Math.log(pair.y) })),
      method,
      ({ intercept, slope }, x) => Math.exp(intercept + slope * Math.log(x)),
    );
  },
});

/** 内置回归拟合语义定义列表 */
export const BUILTIN_DATA_REGRESSIONS: ReadonlyArray<AnyDataRegressionDefinition> = [
  autoRegressionDefinition,
  linearRegressionDefinition,
  quadraticRegressionDefinition,
  polynomialRegressionDefinition,
  logarithmicRegressionDefinition,
  exponentialRegressionDefinition,
  powerRegressionDefinition,
];

/** 内置回归拟合同步计算实现列表 */
export const BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS: ReadonlyArray<AnySynchronousDataRegressionImplementation> = [
  autoRegressionImplementation,
  linearRegressionImplementation,
  quadraticRegressionImplementation,
  polynomialRegressionImplementation,
  logarithmicRegressionImplementation,
  exponentialRegressionImplementation,
  powerRegressionImplementation,
];
