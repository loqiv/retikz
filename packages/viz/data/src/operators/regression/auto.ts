import { RetikzDataError, RetikzDataErrorCode } from '../../error';
import { computeDataValue, runDataComputation, runDataComputationAsync } from '../../shared';
import type { DataComputation } from '../../shared';
import type { RegressionFitContext, RegressionModel, RegressionPair } from './contract';
import { defineRegression, defineRegressionImplementation } from './contract';
import { evaluateRegression } from './evaluate';
import type { IRRegressionMethod } from './schema';
import { BUILTIN_REGRESSION_METHOD_SCHEMAS, BuiltinRegressionMethod } from './schema';

/** `auto` 自动回归语义定义：通过 `dependencies` 声明有序候选回归方法 */
export const autoRegressionDefinition = defineRegression({
  kind: BuiltinRegressionMethod.Auto,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Auto,
  dependencies: operation => operation.candidates,
});

/** 依次拟合候选回归方法并选出均方误差最小者；用生成器统一同步/异步流程，确保结果只取决于候选顺序而非异步完成先后 */
function* computeAutoRegression(
  pairs: ReadonlyArray<RegressionPair>,
  candidates: ReadonlyArray<IRRegressionMethod>,
  context: RegressionFitContext,
): DataComputation<RegressionModel> {
  let best: RegressionModel | undefined;
  let minimumError = Infinity;
  const exclusions: Array<{ index: number; method: IRRegressionMethod; cause: RetikzDataError }> = [];
  for (const [index, method] of candidates.entries()) {
    let model: RegressionModel;
    try {
      model = yield* computeDataValue(() => context.fitRegression(index, pairs));
    } catch (cause) {
      if (!(cause instanceof RetikzDataError) || cause.code !== RetikzDataErrorCode.RegressionNotApplicable)
        throw cause;
      exclusions.push({ index, method, cause });
      continue;
    }
    const score = evaluateRegression(pairs, model);
    if (score.meanSquaredError < minimumError) {
      minimumError = score.meanSquaredError;
      best = model;
    }
  }
  if (best === undefined)
    throw new RetikzDataError(
      `data: auto regression has no applicable candidates: ${exclusions.map(item => `[${item.index}] ${item.method.kind}: ${item.cause.message}`).join('; ')}`,
      { cause: exclusions },
    );
  return best;
}

/** `auto` 自动回归计算实现：同时提供同步与异步拟合入口，共用同一套候选评估逻辑 */
export const autoRegressionImplementation = defineRegressionImplementation({
  definition: autoRegressionDefinition,
  fit: (pairs, operation, context) => runDataComputation(computeAutoRegression(pairs, operation.candidates, context)),
  fitAsync: (pairs, operation, context) =>
    runDataComputationAsync(computeAutoRegression(pairs, operation.candidates, context)),
});
