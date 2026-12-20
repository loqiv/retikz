import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError, RetikzDataErrorCode } from '../../error';
import type { DataRegressionModel, DataRegressionPair } from './contract';
import type { IRDataRegressionMethod } from './schema';

/** 一元线性回归拟合得到的截距与斜率 */
type LinearCoefficients = Readonly<{
  intercept: number;
  slope: number;
}>;

/** 构造带方法名称前缀的常规回归计算错误 */
const regressionError = (method: IRDataRegressionMethod, message: string): RetikzDataError =>
  new RetikzDataError(`data: ${method.kind} regression ${message}`);

/** 构造表示当前数据不满足方法前提条件的错误（`auto` 回归会自动跳过此类候选） */
const notApplicable = (method: IRDataRegressionMethod, message: string): RetikzDataError =>
  new RetikzDataError(`data: ${method.kind} regression ${message}`, {
    code: RetikzDataErrorCode.RegressionNotApplicable,
  });

/** 校验中间量或预测值是否为有限数值，非有限时立即报错 */
const assertFiniteResult = (method: IRDataRegressionMethod, value: number, label: string): void => {
  if (!isFiniteNumber(value)) throw regressionError(method, `produced a non-finite ${label}`);
};

/** 校验有效观测点数量是否满足最低拟合要求 */
const assertPairCount = (
  pairs: ReadonlyArray<DataRegressionPair>,
  minimum: number,
  method: IRDataRegressionMethod,
): void => {
  if (pairs.length < minimum) {
    throw notApplicable(method, `requires at least ${minimum} finite x/y pairs`);
  }
};

/** 校验指定坐标轴上的所有观测值严格大于 0（供对数、指数与幂函数回归使用） */
export const assertPositiveDomain = (
  pairs: ReadonlyArray<DataRegressionPair>,
  method: IRDataRegressionMethod,
  axis: 'x' | 'y' | 'x/y',
): void => {
  const valid = pairs.every(pair => {
    switch (axis) {
      case 'x':
        return pair.x > 0;
      case 'y':
        return pair.y > 0;
      default:
        return pair.x > 0 && pair.y > 0;
    }
  });
  if (!valid) throw notApplicable(method, `requires positive ${axis} values`);
};

/** ⚡对观测点去均值后求一元最小二乘斜率与截距：合并均值与协方差循环为两遍无闭包扫描 */
const fitCenteredLinear = (
  pairs: ReadonlyArray<DataRegressionPair>,
  method: IRDataRegressionMethod,
): LinearCoefficients => {
  assertPairCount(pairs, 2, method);
  const n = pairs.length;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += pairs[i].x;
    sumY += pairs[i].y;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  assertFiniteResult(method, meanX, 'x mean');
  assertFiniteResult(method, meanY, 'y mean');

  let varianceX = 0;
  let covarianceXY = 0;
  for (let i = 0; i < n; i++) {
    const dx = pairs[i].x - meanX;
    varianceX += dx * dx;
    covarianceXY += dx * (pairs[i].y - meanY);
  }
  assertFiniteResult(method, varianceX, 'x variance');
  if (varianceX <= 0) {
    throw notApplicable(method, 'x variance is zero; distinct x values are required');
  }

  const slope = covarianceXY / varianceX;
  const intercept = meanY - slope * meanX;
  assertFiniteResult(method, slope, 'slope coefficient');
  assertFiniteResult(method, intercept, 'intercept coefficient');

  return { intercept, slope };
};

/** 先对（可能已做对数变换的）观测点做线性拟合，再通过 `inverse` 将预测值映射回原数据空间 */
export const linearModel = (
  pairs: ReadonlyArray<DataRegressionPair>,
  method: IRDataRegressionMethod,
  inverse: (coefficients: LinearCoefficients, x: number) => number,
): DataRegressionModel => {
  const coefficients = fitCenteredLinear(pairs, method);
  return {
    predict: x => {
      const prediction = inverse(coefficients, x);
      assertFiniteResult(method, prediction, 'prediction');
      return prediction;
    },
  };
};

/** 计算系数矩阵的无穷范数（各行元素绝对值之和的最大值），用于确定奇异判定容差 */
const coefficientInfinityNorm = (matrix: Array<Array<number>>): number =>
  matrix.reduce(
    (maximum, row) =>
      Math.max(
        maximum,
        row.reduce((sum, value) => sum + Math.abs(value), 0),
      ),
    0,
  );

/** 用带行缩放部分主元的高斯消元法原地求解正规方程组，矩阵秩亏或出现非有限数时抛错 */
const solveNormalEquations = (
  matrix: Array<Array<number>>,
  result: Array<number>,
  method: IRDataRegressionMethod,
): Array<number> => {
  const dimension = matrix.length;
  const matrixNorm = coefficientInfinityNorm(matrix);
  const tolerance = Number.EPSILON * dimension * Math.max(1, matrixNorm);
  const rowScales = matrix.map(row => Math.max(...row.map(value => Math.abs(value))));

  if (
    !isFiniteNumber(matrixNorm) ||
    matrix.some(row => row.some(value => !isFiniteNumber(value))) ||
    result.some(value => !isFiniteNumber(value))
  ) {
    throw regressionError(method, 'normal equations contain non-finite coefficients');
  }

  for (let column = 0; column < dimension; column++) {
    let pivotRow = column;
    let pivotRatio = -1;

    for (let row = column; row < dimension; row++) {
      const scale = rowScales[row];
      const ratio = scale > 0 ? Math.abs(matrix[row][column]) / scale : 0;
      if (ratio > pivotRatio) {
        pivotRatio = ratio;
        pivotRow = row;
      }
    }

    if (pivotRow !== column) {
      [matrix[column], matrix[pivotRow]] = [matrix[pivotRow], matrix[column]];
      [result[column], result[pivotRow]] = [result[pivotRow], result[column]];
      [rowScales[column], rowScales[pivotRow]] = [rowScales[pivotRow], rowScales[column]];
    }

    const pivot = matrix[column][column];
    assertFiniteResult(method, pivot, 'matrix pivot');
    if (Math.abs(pivot) <= tolerance) {
      throw notApplicable(method, 'design matrix is rank deficient');
    }

    for (let row = column + 1; row < dimension; row++) {
      const factor = matrix[row][column] / pivot;
      matrix[row][column] = 0;

      for (let index = column + 1; index < dimension; index++) {
        matrix[row][index] -= factor * matrix[column][index];
      }

      result[row] -= factor * result[column];
    }
  }

  const coefficients = Array<number>(dimension).fill(0);

  for (let row = dimension - 1; row >= 0; row--) {
    let known = 0;

    for (let column = row + 1; column < dimension; column++) {
      known += matrix[row][column] * coefficients[column];
    }

    coefficients[row] = (result[row] - known) / matrix[row][row];
    assertFiniteResult(method, coefficients[row], 'polynomial coefficient');
  }

  return coefficients;
};

/** 先将自变量归一化到 `[-1, 1]` 以改善条件数，再用正规方程求解指定阶数的多项式最小二乘模型 */
export const fitPolynomial = (
  pairs: ReadonlyArray<DataRegressionPair>,
  degree: number,
  method: IRDataRegressionMethod,
): DataRegressionModel => {
  const dimension = degree + 1;
  assertPairCount(pairs, dimension, method);

  const distinctX = new Set<number>();
  let minimumX = Infinity;
  let maximumX = -Infinity;
  for (const pair of pairs) {
    const x = pair.x;
    if (distinctX.size < dimension) distinctX.add(x);
    if (x < minimumX) minimumX = x;
    if (x > maximumX) maximumX = x;
  }
  if (distinctX.size < dimension) {
    throw notApplicable(method, `requires at least ${dimension} distinct x values`);
  }

  const center = minimumX + (maximumX - minimumX) / 2;
  const scale = Math.max(maximumX - center, center - minimumX);
  if (!isFiniteNumber(center) || !isFiniteNumber(scale) || scale <= 0) {
    throw regressionError(method, 'cannot normalize the x domain');
  }

  const matrix = Array.from({ length: dimension }, () => Array<number>(dimension).fill(0));
  const result = Array<number>(dimension).fill(0);
  const basis = Array<number>(dimension).fill(1);

  // ⚡利用正规矩阵对称性仅累加主对角及上三角，结束后镜像补齐下三角，近乎减半内层乘加次数
  for (const pair of pairs) {
    const normalizedX = (pair.x - center) / scale;
    basis[0] = 1;

    for (let power = 1; power < dimension; power++) basis[power] = basis[power - 1] * normalizedX;

    for (let row = 0; row < dimension; row++) {
      const bRow = basis[row];
      const mRow = matrix[row];
      result[row] += bRow * pair.y;
      for (let column = row; column < dimension; column++) mRow[column] += bRow * basis[column];
    }
  }
  for (let row = 1; row < dimension; row++) {
    for (let column = 0; column < row; column++) matrix[row][column] = matrix[column][row];
  }

  const coefficients = solveNormalEquations(matrix, result, method);

  return {
    predict: x => {
      const normalizedX = (x - center) / scale;
      let prediction = coefficients[degree];

      for (let index = degree - 1; index >= 0; index--) prediction = prediction * normalizedX + coefficients[index];

      assertFiniteResult(method, prediction, 'prediction');
      return prediction;
    },
  };
};
