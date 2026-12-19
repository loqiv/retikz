import type { Awaitable } from '@retikz/foundation';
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
  fitRegressionOperatorAsync,
  fitRegressionOperatorSync,
  resolveDataRegression,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveRegressionOperator,
} from '../../operators/regression';
import type { IRDataTransform } from '../types';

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
type BoundRegressionCandidate<TResult extends Awaitable<DataRegressionModel> = Awaitable<DataRegressionModel>> =
  Readonly<{
    operator: DataRegressionOperator;
    implementation: AnyDataRegressionImplementation<TResult>;
  }>;

/** 单个候选回归的拟合结果（成功模型或失败原因） */
type CandidateFitOutcome = Readonly<{ ok: true; model: DataRegressionModel }> | Readonly<{ ok: false; cause: unknown }>;

/** 被排除的不适用候选及其原因 */
type CandidateExclusion = Readonly<{ index: number; method: IRDataRegressionMethod; cause: RetikzDataError }>;

/** `smooth` 变换消费的分组回归拟合器契约 */
export type SmoothRegressionFitter<TResult extends Awaitable<DataRegressionModel> = Awaitable<DataRegressionModel>> =
  Readonly<{
    /** 对单组有限数值观测点执行拟合并返回预测模型 */
    fit: (pairs: ReadonlyArray<DataRegressionPair>, options?: DataRegressionFitOptions) => TResult;
  }>;

/** 创建按声明顺序累计候选拟合与评估结果的选择器，保证同步与异步错误优先级及同分规则一致 */
const createCandidateSelector = (pairs: ReadonlyArray<DataRegressionPair>) => {
  let best: DataRegressionModel | undefined;
  let minimumError = Number.POSITIVE_INFINITY;
  const exclusions: Array<CandidateExclusion> = [];

  const record = (index: number, method: IRDataRegressionMethod, outcome: CandidateFitOutcome): void => {
    if (!outcome.ok) {
      if (
        outcome.cause instanceof RetikzDataError &&
        outcome.cause.code === RetikzDataErrorCode.RegressionNotApplicable
      ) {
        exclusions.push({ index, method, cause: outcome.cause });
        return;
      }

      throw outcome.cause;
    }

    const score = evaluateDataRegression(pairs, outcome.model);
    if (score.meanSquaredError < minimumError) {
      minimumError = score.meanSquaredError;
      best = outcome.model;
    }
  };

  const finalize = (): DataRegressionModel => {
    if (best === undefined) {
      throw new RetikzDataError(
        `data: auto regression has no applicable candidates: ${exclusions.map(item => `[${item.index}] ${item.method.kind}: ${item.cause.message}`).join('; ')}`,
        { code: RetikzDataErrorCode.RegressionNotApplicable, cause: exclusions },
      );
    }

    return best;
  };

  return { record, finalize };
};

/** 一次性将回归算子列表与对应实现配对，并校验实现存在且关联定义一致 */
const bindRegressionCandidates = <TResult extends Awaitable<DataRegressionModel>>(
  operators: ReadonlyArray<DataRegressionOperator>,
  implementations: ReadonlyMap<string, AnyDataRegressionImplementation<TResult>>,
  missingMessage: string,
): Array<BoundRegressionCandidate<TResult>> =>
  operators.map(operator => {
    const implementation = implementations.get(operator.operation.kind);
    if (implementation === undefined) throw new RetikzDataError(missingMessage);
    if (implementation.definition !== operator.definition)
      throw new RetikzDataError(`data: regression "${operator.operation.kind}" references a different Definition`);
    return { operator, implementation };
  });

/** 判断变换声明是否为 `smooth` 的 `auto` 多候选择优模式 */
const isAutoSmoothOperation = (operation: IRDataTransform): boolean => {
  if (operation.kind !== 'smooth' || !('method' in operation.params)) return false;
  const { method } = operation.params;
  return (
    typeof method === 'object' &&
    method !== null &&
    !Array.isArray(method) &&
    'kind' in method &&
    method.kind === AUTO_SMOOTH_METHOD_KIND
  );
};

/** 按声明顺序同步拟合候选列表，并返回拟合度最高的模型 */
const fitAutoRegression = (
  candidates: ReadonlyArray<BoundRegressionCandidate<DataRegressionModel>>,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): DataRegressionModel => {
  const selector = createCandidateSelector(pairs);

  for (let index = 0; index < candidates.length; index++) {
    const { operator, implementation } = candidates[index];
    let outcome: CandidateFitOutcome;
    try {
      outcome = { ok: true, model: fitRegressionOperatorSync(operator, implementation, pairs, options) };
    } catch (cause) {
      outcome = { ok: false, cause };
    }
    selector.record(index, operator.operation, outcome);
  }

  return selector.finalize();
};

/** 在已绑定实现的候选列表上并发执行异步拟合，并按声明顺序确定性选出拟合度最高的模型 */
const fitAutoRegressionAsync = async (
  candidates: ReadonlyArray<BoundRegressionCandidate>,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): Promise<DataRegressionModel> => {
  const outcomes: Array<CandidateFitOutcome> = await Promise.all(
    candidates.map(async ({ operator, implementation }) => {
      try {
        return { ok: true as const, model: await fitRegressionOperatorAsync(operator, implementation, pairs, options) };
      } catch (cause) {
        return { ok: false as const, cause };
      }
    }),
  );

  const selector = createCandidateSelector(pairs);
  for (let index = 0; index < outcomes.length; index++) {
    selector.record(index, candidates[index].operator.operation, outcomes[index]);
  }
  return selector.finalize();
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
  implementations: ReadonlyMap<
    string,
    AnyDataRegressionImplementation<DataRegressionModel>
  > = resolveDataRegressionImplementationRegistry<AnyDataRegressionImplementation<DataRegressionModel>>(registry),
): SmoothRegressionFitter<DataRegressionModel> => {
  if (method.kind !== AUTO_SMOOTH_METHOD_KIND) return resolveDataRegression(method, registry, implementations);

  const operators = expandSmoothRegressionMethods(method).map(candidate =>
    resolveRegressionOperator(candidate, registry),
  );
  const candidates = bindRegressionCandidates(
    operators,
    implementations,
    'data: regression operator has no local implementation',
  );

  return {
    fit: (pairs, options = {}) => fitAutoRegression(candidates, pairs, options),
  };
};

/** 基于预检阶段解析出的回归算子与实现，构造可供 `smooth` 异步执行复用的拟合器 */
export const resolveAsyncSmoothRegression = (
  operation: IRDataTransform,
  operators: ReadonlyArray<DataRegressionOperator>,
  implementations: ReadonlyMap<string, AnyDataRegressionImplementation>,
): SmoothRegressionFitter<Promise<DataRegressionModel>> => {
  const candidates = bindRegressionCandidates(operators, implementations, 'data: missing prepared regression');
  const useAutoSelection = isAutoSmoothOperation(operation);

  return {
    fit: async (pairs, options = {}) => {
      if (candidates.length === 0) throw new RetikzDataError('data: undeclared regression operator');
      if (useAutoSelection) return fitAutoRegressionAsync(candidates, pairs, options);
      const { operator, implementation } = candidates[0];
      return fitRegressionOperatorAsync(operator, implementation, pairs, options);
    },
  };
};
