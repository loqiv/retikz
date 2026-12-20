import { array, literal, strictObject, string, union } from 'zod';

import { RetikzDataError, RetikzDataErrorCode } from '../../error';
import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  DataRegressionFitOptions,
  DataRegressionModel,
  DataRegressionOperator,
  DataRegressionPair,
  IRDataRegressionMethod,
} from '../../operators/regression';
import {
  BuiltinDataRegressionMethod,
  DataRegressionMethodSchema,
  evaluateDataRegression,
  fitRegressionOperator,
  resolveDataRegression,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveRegressionOperator,
} from '../../operators/regression';

/** `smooth` 变换中触发多候选择优的保留方法标识 */
const AUTO_SMOOTH_METHOD_KIND = 'auto';

/** `auto` 模式默认比较的有序原子回归候选列表（不含 `polynomial` 与自定义方法） */
const DEFAULT_AUTO_REGRESSION_CANDIDATES: ReadonlyArray<IRDataRegressionMethod> = [
  { kind: BuiltinDataRegressionMethod.Linear },
  { kind: BuiltinDataRegressionMethod.Quadratic },
  { kind: BuiltinDataRegressionMethod.Logarithmic },
  { kind: BuiltinDataRegressionMethod.Exponential },
  { kind: BuiltinDataRegressionMethod.Power },
];

/** 校验 `smooth` 中 `{ kind: 'auto', candidates? }` 的精确结构，并将字符串简写归一化为方法对象 */
const AutoSmoothMethodSchema = strictObject({
  kind: literal(AUTO_SMOOTH_METHOD_KIND),
  candidates: array(
    union([
      string()
        .trim()
        .min(1)
        .transform(kind => ({ kind })),
      DataRegressionMethodSchema,
    ]),
  )
    .min(1)
    .optional(),
});

/** 已绑定计算实现的单个回归候选 */
type BoundRegressionCandidate = Readonly<{
  operator: DataRegressionOperator;
  implementation: AnyDataRegressionImplementation;
}>;

/** 被排除的不适用候选及其原因 */
type CandidateExclusion = Readonly<{ index: number; method: IRDataRegressionMethod; cause: RetikzDataError }>;

/** `smooth` 变换消费的同步分组回归拟合器契约 */
export type SmoothRegressionFitter = Readonly<{
  /** 对单组有限数值观测点执行同步拟合并返回预测模型 */
  fit: (pairs: ReadonlyArray<DataRegressionPair>, options?: DataRegressionFitOptions) => DataRegressionModel;
}>;

/** 按声明顺序同步拟合候选列表，并返回拟合度最高的模型 */
const fitAutoRegression = (
  candidates: ReadonlyArray<BoundRegressionCandidate>,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): DataRegressionModel => {
  let best: DataRegressionModel | undefined;
  let minimumError = Number.POSITIVE_INFINITY;
  const exclusions: Array<CandidateExclusion> = [];

  for (let index = 0; index < candidates.length; index++) {
    const { operator, implementation } = candidates[index];
    let model: DataRegressionModel;
    try {
      model = fitRegressionOperator(operator, implementation, pairs, options);
    } catch (cause) {
      if (cause instanceof RetikzDataError && cause.code === RetikzDataErrorCode.RegressionNotApplicable) {
        exclusions.push({ index, method: operator.operation, cause });
        continue;
      }

      throw cause;
    }

    const score = evaluateDataRegression(pairs, model);
    if (score.meanSquaredError < minimumError) {
      minimumError = score.meanSquaredError;
      best = model;
    }
  }

  if (best === undefined) {
    throw new RetikzDataError(
      `data: auto regression has no applicable candidates: ${exclusions.map(item => `[${item.index}] ${item.method.kind}: ${item.cause.message}`).join('; ')}`,
      { code: RetikzDataErrorCode.RegressionNotApplicable, cause: exclusions },
    );
  }

  return best;
};

/** 将 `smooth` 的方法声明展开为有序的原子回归方法列表；`auto` 模式下校验候选非空且禁止嵌套 `auto` */
export const expandSmoothRegressionMethods = (
  method: IRDataRegressionMethod,
): ReadonlyArray<IRDataRegressionMethod> => {
  if (method.kind !== AUTO_SMOOTH_METHOD_KIND) return [method];

  const parsed = AutoSmoothMethodSchema.safeParse(method);
  if (!parsed.success) {
    throw new RetikzDataError(`data: invalid auto regression method: ${parsed.error.message}`, {
      cause: parsed.error,
    });
  }

  const candidates = parsed.data.candidates ?? DEFAULT_AUTO_REGRESSION_CANDIDATES;
  for (const candidate of candidates) {
    if (candidate.kind === AUTO_SMOOTH_METHOD_KIND) {
      throw new RetikzDataError('data: auto regression candidates cannot include "auto"');
    }
  }

  return candidates;
};

/** 解析 `smooth` 的同步回归拟合器（统一处理单方法与 `auto` 多候选择优），供多个分组复用 */
export const resolveSmoothRegression = (
  method: IRDataRegressionMethod,
  registry: ReadonlyMap<string, AnyDataRegressionDefinition> = resolveDataRegressionRegistry(),
  implementations: ReadonlyMap<string, AnyDataRegressionImplementation> = resolveDataRegressionImplementationRegistry(
    registry,
  ),
): SmoothRegressionFitter => {
  if (method.kind !== AUTO_SMOOTH_METHOD_KIND) return resolveDataRegression(method, registry, implementations);

  const candidates = expandSmoothRegressionMethods(method).map(candidate => {
    const operator = resolveRegressionOperator(candidate, registry);
    const implementation = implementations.get(operator.operation.kind);
    if (implementation === undefined)
      throw new RetikzDataError('data: regression operator has no local implementation');
    if (implementation.definition !== operator.definition)
      throw new RetikzDataError(`data: regression "${operator.operation.kind}" references a different Definition`);
    return { operator, implementation };
  });

  return {
    fit: (pairs, options = {}) => fitAutoRegression(candidates, pairs, options),
  };
};
