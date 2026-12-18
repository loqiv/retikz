import { RetikzDataError, RetikzDataErrorCode } from '../../error';
import { computeDataValue, runDataComputation, runDataComputationAsync } from '../../shared';
import type { DataComputation } from '../../shared';
import type { DataRegressionFitContext, DataRegressionModel, DataRegressionPair } from './contract';
import { defineDataRegression, defineDataRegressionImplementation } from './contract';
import { evaluateDataRegression } from './evaluate';
import type { IRDataRegressionMethod } from './schema';
import { BUILTIN_REGRESSION_METHOD_SCHEMAS, BuiltinDataRegressionMethod } from './schema';

/** `auto` 自动回归语义定义：通过 `regressions` 声明有序候选回归方法 */
export const autoRegressionDefinition = defineDataRegression({
  kind: BuiltinDataRegressionMethod.Auto,
  schema: BUILTIN_REGRESSION_METHOD_SCHEMAS.Auto,
  regressions: operation => operation.candidates,
});

/** 依次拟合候选回归方法并选出均方误差最小者；用生成器统一同步/异步流程，确保结果只取决于候选顺序而非异步完成先后 */
function* computeAutoRegression(
  pairs: ReadonlyArray<DataRegressionPair>,
  candidates: ReadonlyArray<IRDataRegressionMethod>,
  context: DataRegressionFitContext,
): DataComputation<DataRegressionModel> {
  let best: DataRegressionModel | undefined;
  let minimumError = Infinity;
  const exclusions: Array<{ index: number; method: IRDataRegressionMethod; cause: RetikzDataError }> = [];
  for (const [index, method] of candidates.entries()) {
    let model: DataRegressionModel;
    try {
      model = yield* computeDataValue(() => context.fitRegression(index, pairs));
    } catch (cause) {
      if (!(cause instanceof RetikzDataError) || cause.code !== RetikzDataErrorCode.RegressionNotApplicable)
        throw cause;
      exclusions.push({ index, method, cause });
      continue;
    }
    const score = evaluateDataRegression(pairs, model);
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
export const autoRegressionImplementation = defineDataRegressionImplementation({
  definition: autoRegressionDefinition,
  fit: (pairs, operation, context) => runDataComputation(computeAutoRegression(pairs, operation.candidates, context)),
  fitAsync: (pairs, operation, context) =>
    runDataComputationAsync(computeAutoRegression(pairs, operation.candidates, context)),
});
