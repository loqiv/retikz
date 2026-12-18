import { array, literal, strictObject, string, union } from 'zod';

import { RetikzDataError, RetikzDataErrorCode } from '../error';
import type {
  AnyDataRegressionDefinition,
  AnyDataRegressionImplementation,
  AnySynchronousDataRegressionImplementation,
  DataRegressionFitOptions,
  DataRegressionModel,
  DataRegressionOperator,
  DataRegressionPair,
  IRDataRegressionMethod,
} from '../operators/regression';
import {
  BuiltinDataRegressionMethod,
  DataRegressionMethodSchema,
  evaluateDataRegression,
  fitRegressionOperatorAsync,
  fitRegressionOperatorSync,
  resolveDataRegressionImplementationRegistry,
  resolveDataRegressionRegistry,
  resolveRegressionOperator,
} from '../operators/regression';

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
    .default(() => DEFAULT_AUTO_REGRESSION_CANDIDATES.map(method => ({ ...method }))),
});

/** 单个候选回归的拟合结果（成功模型或失败原因） */
type CandidateFitOutcome = Readonly<{ ok: true; model: DataRegressionModel }> | Readonly<{ ok: false; cause: unknown }>;

/** 被排除的不适用候选及其原因 */
type CandidateExclusion = Readonly<{ index: number; method: IRDataRegressionMethod; cause: RetikzDataError }>;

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

/** 判断平滑方法声明是否为 `auto` 多候选择优模式 */
export const isAutoSmoothMethod = (method: IRDataRegressionMethod): boolean => method.kind === AUTO_SMOOTH_METHOD_KIND;

/** 将 `smooth` 的方法声明展开为有序的原子回归方法列表；`auto` 模式下校验候选非空且禁止嵌套 `auto` */
export const expandSmoothRegressionMethods = (method: IRDataRegressionMethod): Array<IRDataRegressionMethod> => {
  if (!isAutoSmoothMethod(method)) return [method];

  const parsed = AutoSmoothMethodSchema.safeParse(method);
  if (!parsed.success) {
    throw new RetikzDataError(`data: invalid auto regression method: ${parsed.error.message}`, {
      cause: parsed.error,
    });
  }

  for (const candidate of parsed.data.candidates) {
    if (candidate.kind === AUTO_SMOOTH_METHOD_KIND) {
      throw new RetikzDataError('data: auto regression candidates cannot include "auto"');
    }
  }

  return parsed.data.candidates;
};

/** 同步解析 `auto` 候选列表与对应实现，返回可供多个分组复用的最优模型选择函数 */
export const resolveAutoSmoothSync = (
  method: IRDataRegressionMethod,
  registry: ReadonlyMap<string, AnyDataRegressionDefinition> = resolveDataRegressionRegistry(),
  implementations: ReadonlyMap<
    string,
    AnySynchronousDataRegressionImplementation
  > = resolveDataRegressionImplementationRegistry<AnySynchronousDataRegressionImplementation>(registry),
): ((pairs: ReadonlyArray<DataRegressionPair>, options?: DataRegressionFitOptions) => DataRegressionModel) => {
  const candidates = expandSmoothRegressionMethods(method).map(candidate => {
    const operator = resolveRegressionOperator(candidate, registry);
    const implementation = implementations.get(operator.operation.kind);
    if (implementation === undefined)
      throw new RetikzDataError('data: regression operator has no local implementation');
    if (implementation.definition !== operator.definition)
      throw new RetikzDataError(`data: regression "${operator.operation.kind}" references a different Definition`);
    return { operator, implementation };
  });

  return (pairs, options = {}) => {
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
};

/** 在已预检的扁平回归算子列表上并发执行异步拟合，并按声明顺序确定性选出拟合度最高的模型 */
export const fitBestRegressionAsync = async (
  operators: ReadonlyArray<DataRegressionOperator>,
  implementations: ReadonlyMap<string, AnyDataRegressionImplementation>,
  pairs: ReadonlyArray<DataRegressionPair>,
  options: DataRegressionFitOptions = {},
): Promise<DataRegressionModel> => {
  const outcomes: Array<CandidateFitOutcome> = await Promise.all(
    operators.map(async operator => {
      const implementation = implementations.get(operator.operation.kind);
      if (implementation === undefined)
        return { ok: false as const, cause: new RetikzDataError('data: missing prepared regression') };
      try {
        return { ok: true as const, model: await fitRegressionOperatorAsync(operator, implementation, pairs, options) };
      } catch (cause) {
        return { ok: false as const, cause };
      }
    }),
  );

  const selector = createCandidateSelector(pairs);
  for (let index = 0; index < outcomes.length; index++) {
    selector.record(index, operators[index].operation, outcomes[index]);
  }
  return selector.finalize();
};
