import { RetikzDataError } from '../../error';
import type { DataRegressionModel, DataRegressionPair } from './contract';

/** 原始因变量空间中的样本内拟合优度 */
export type DataRegressionScore = Readonly<{
  /** 决定系数；常量响应时未定义 */
  rSquared: number | null;
  /** 同一批观测的均方误差 */
  meanSquaredError: number;
}>;

/**
 * ⚡在原始观测点上评估回归模型的拟合优度：保持 Kahan 补偿求和精度，同时消除 4 份 `pairs.map` 中间数组分配
 * @param pairs 原始 `(x, y)` 有限观测点列表，至少需要 2 个点
 * @param model 待评估的回归预测模型
 * @returns 决定系数 `rSquared`（所有 `y` 恒相等时为 `null`）与均方误差 `meanSquaredError`
 * @throws {RetikzDataError} 观测点少于 2 个、模型预测抛错、返回非有限值或指标溢出
 */
export const evaluateDataRegression = (
  pairs: ReadonlyArray<DataRegressionPair>,
  model: DataRegressionModel,
): DataRegressionScore => {
  const n = pairs.length;
  if (n < 2) throw new RetikzDataError('data: regression evaluation requires at least two observations');
  let scale = 0;
  const predictions = new Array<number>(n);
  const firstY = pairs[0].y;
  let constant = true;

  for (let i = 0; i < n; i++) {
    const pair = pairs[i];
    let prediction: number;
    try {
      prediction = model.predict(pair.x);
    } catch (cause) {
      if (cause instanceof RetikzDataError) throw cause;
      throw new RetikzDataError('data: regression evaluation failed', { cause });
    }
    if (!Number.isFinite(prediction))
      throw new RetikzDataError('data: regression evaluation produced a non-finite prediction');
    predictions[i] = prediction;
    if (pair.y !== firstY) constant = false;
    const absY = Math.abs(pair.y);
    const absPred = Math.abs(prediction);
    if (absY > scale) scale = absY;
    if (absPred > scale) scale = absPred;
  }

  if (scale === 0) return { rSquared: null, meanSquaredError: 0 };

  // 单遍 Kahan 累加缩放均值、缩放残差平方和与原始 MSE（保持 `/ scale` 避免乘倒数引入 1 ULP 舍入差异）
  let meanSum = 0;
  let meanCorr = 0;
  let resSum = 0;
  let resCorr = 0;
  let mseSum = 0;
  let mseCorr = 0;

  for (let i = 0; i < n; i++) {
    const y = pairs[i].y;
    const pred = predictions[i];
    const scaledY = y / scale;

    const adjMean = scaledY - meanCorr;
    const nextMean = meanSum + adjMean;
    meanCorr = nextMean - meanSum - adjMean;
    meanSum = nextMean;

    const scaledDiff = scaledY - pred / scale;
    const adjRes = scaledDiff * scaledDiff - resCorr;
    const nextRes = resSum + adjRes;
    resCorr = nextRes - resSum - adjRes;
    resSum = nextRes;

    const rawDiff = y - pred;
    const adjMse = rawDiff * rawDiff - mseCorr;
    const nextMse = mseSum + adjMse;
    mseCorr = nextMse - mseSum - adjMse;
    mseSum = nextMse;
  }

  const mean = meanSum / n;
  const meanSquaredError = mseSum / n;

  let rSquared: number | null = null;
  if (!constant) {
    let totSum = 0;
    let totCorr = 0;
    for (let i = 0; i < n; i++) {
      const diff = pairs[i].y / scale - mean;
      const adjTot = diff * diff - totCorr;
      const nextTot = totSum + adjTot;
      totCorr = nextTot - totSum - adjTot;
      totSum = nextTot;
    }
    rSquared = 1 - resSum / totSum;
  }

  if (!Number.isFinite(meanSquaredError) || (rSquared !== null && !Number.isFinite(rSquared)))
    throw new RetikzDataError('data: regression evaluation produced a non-finite score');
  return { rSquared, meanSquaredError };
};
