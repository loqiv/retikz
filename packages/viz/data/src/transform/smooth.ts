import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../error';
import { readFieldPath } from '../model';
import type {
  AnySynchronousDataRegressionImplementation,
  IRDataRegressionMethod,
  DataRegressionFitOptions,
  DataRegressionModel,
  DataRegressionPair,
} from '../operators/regression';
import {
  BuiltinDataRegressionMethod,
  resolveDataRegression,
  resolvePreparedRegression,
  resolveDataRegressionImplementationRegistry,
} from '../operators/regression';
import type { DataComputation, DataRecord } from '../shared';
import { computeDataValue, runDataComputation } from '../shared';
import type { DataTransformContext } from './contract';
import { groupRowsByFields, linearSamplesOf, prepareSampleProvenance } from './shared';
import type { IRDataSmoothTransform } from './types';

/** 回归平滑的默认等距采样点数 */
const DEFAULT_SMOOTH_SAMPLE_COUNT = 64;

/** 参与回归拟合的单条有限 `(x, y)` 观测点 */
type SmoothPair = {
  x: number;
  y: number;
};

/** 从分组数据行中提取 `x` 与 `y` 均为有限数值的观测点对 */
const finitePairsOf = (rows: Array<DataRecord>, xField: string, yField: string): Array<SmoothPair> => {
  const pairs: Array<SmoothPair> = [];

  for (const row of rows) {
    const x = readFieldPath(row, xField);
    const y = readFieldPath(row, yField);
    if (isFiniteNumber(x) && isFiniteNumber(y)) pairs.push({ x, y });
  }

  return pairs;
};

/** 确定回归曲线采样区间：未显式指定 `extent` 时取观测点的 `x` 范围，至少需要两个不同的有限 `x` 值 */
const calculateSampleExtent = (operation: IRDataSmoothTransform, pairs: Array<SmoothPair>): [number, number] => {
  if (operation.params.extent !== undefined) return operation.params.extent;

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const pair of pairs) {
    min = Math.min(min, pair.x);
    max = Math.max(max, pair.x);
  }

  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
    throw new RetikzDataError('data: smooth inferred extent requires at least two distinct finite x values');
  }

  return [min, max];
};

/** 格式化当前分组的键值摘要，用于回归拟合失败时的错误定位信息 */
const groupSummaryOf = (operation: IRDataSmoothTransform, values: DataRecord): string =>
  operation.params.groupBy === undefined
    ? 'ungrouped rows'
    : operation.params.groupBy.map(field => `${field}=${JSON.stringify(values[field])}`).join(', ');

/** 解析 `smooth` 变换使用的回归方法，省略时默认采用线性回归 */
const smoothMethodOf = (operation: IRDataSmoothTransform): IRDataRegressionMethod =>
  operation.params.method ?? { kind: BuiltinDataRegressionMethod.Linear };

/** 提取 `smooth` 变换读取的输入字段（`x`、`y` 与可选分组字段） */
export const smoothInputFields = (operation: IRDataSmoothTransform): Array<string> => [
  operation.params.x,
  operation.params.y,
  ...(operation.params.groupBy ?? []),
];

/** 同步与异步共用的 `smooth` 生成器：按组拟合回归模型并在采样区间内等距输出 `sampleCount` 个预测点 */
export function* computeSmooth(
  rows: Array<DataRecord>,
  operation: IRDataSmoothTransform,
  context: DataTransformContext,
  regression: {
    fit: (
      pairs: Array<DataRegressionPair>,
      options?: DataRegressionFitOptions,
    ) => DataRegressionModel | Promise<DataRegressionModel>;
    assertExtent: (extent: [number, number]) => void;
  },
): DataComputation<Array<DataRecord>> {
  const method = smoothMethodOf(operation);
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    try {
      const pairs = finitePairsOf(group.rows, operation.params.x, operation.params.y);
      const extent = calculateSampleExtent(operation, pairs);
      const model = yield* computeDataValue(() => regression.fit(pairs, { extent }));
      const sampleCount = operation.params.sampleCount ?? DEFAULT_SMOOTH_SAMPLE_COUNT;
      const attachSource = prepareSampleProvenance(group.rows, context);
      const predictions = linearSamplesOf(extent, sampleCount).map(x =>
        attachSource({
          ...group.values,
          [operation.params.xAs]: x,
          [operation.params.yAs]: model.predict(x),
        }),
      );
      output.push(...predictions);
    } catch (cause) {
      const reason = cause instanceof RetikzDataError ? `: ${cause.message}` : '';
      throw new RetikzDataError(
        `data: smooth transform ${method.kind} regression failed for group ${groupSummaryOf(operation, group.values)}${reason}`,
        { cause },
      );
    }
  }

  return output;
}

/** 同步执行 `smooth` 回归平滑变换，复用 `computeSmooth` 的分组与采样流程 */
export const applySmooth = (
  rows: Array<DataRecord>,
  operation: IRDataSmoothTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(
    computeSmooth(
      rows,
      operation,
      context,
      context.dataRegressionOperators?.[0] === undefined
        ? resolveDataRegression(
            smoothMethodOf(operation),
            context.dataRegressionRegistry,
            context.dataRegressionImplementationRegistry,
          )
        : resolvePreparedRegression(
            context.dataRegressionOperators[0],
            context.dataRegressionImplementationRegistry ??
              resolveDataRegressionImplementationRegistry<AnySynchronousDataRegressionImplementation>(
                context.dataRegressionRegistry,
              ),
          ),
    ),
  );
