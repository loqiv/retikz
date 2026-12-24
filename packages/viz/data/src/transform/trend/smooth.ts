import type { NumericRange } from '@retikz/math';

import type { DataRecord } from '../../_shared';
import { RetikzDataError } from '../../error';
import { prepareFieldReader } from '../../model';
import type { IRDataRegressionMethod } from '../../operators/regression';
import { BuiltinDataRegressionMethod } from '../../operators/regression';
import type { DataTransformContext } from '../contract';
import { groupRowsByFields, linearSamplesOf, prepareSampleProvenance } from '../shared';
import { resolveSmoothRegression } from './auto-regression';
import type { IRDataSmoothTransform } from './schema';

/** 回归平滑的默认等距采样点数 */
const DEFAULT_SMOOTH_SAMPLE_COUNT = 64;

/** 参与回归拟合的单条有限 `(x, y)` 观测点 */
type SmoothPair = {
  x: number;
  y: number;
};

/** ⚡从分组数据行中提取 `x` 与 `y` 均为有限数值的观测点对，复用预编译字段 reader 并内联有限数判定 */
const finitePairsOf = (
  rows: Array<DataRecord>,
  readX: (row: DataRecord) => unknown,
  readY: (row: DataRecord) => unknown,
): Array<SmoothPair> => {
  const pairs: Array<SmoothPair> = [];

  for (const row of rows) {
    const x = readX(row);
    const y = readY(row);
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) {
      pairs.push({ x, y });
    }
  }

  return pairs;
};

/** 确定回归曲线采样区间：未显式指定 `extent` 时取观测点的 `x` 范围，至少需要两个不同的有限 `x` 值 */
const calculateSampleExtent = (operation: IRDataSmoothTransform, pairs: Array<SmoothPair>): NumericRange => {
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

/** 同步执行 `smooth` 回归平滑变换：按组拟合回归模型并在采样区间内等距输出 `sampleCount` 个预测点 */
export const applySmooth = (
  rows: Array<DataRecord>,
  operation: IRDataSmoothTransform,
  context: DataTransformContext,
): Array<DataRecord> => {
  const method = smoothMethodOf(operation);
  const regression = resolveSmoothRegression(
    method,
    context.registries?.regressions,
    context.registries?.regressionImplementations,
  );
  const readX = prepareFieldReader(operation.params.x);
  const readY = prepareFieldReader(operation.params.y);
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    try {
      const pairs = finitePairsOf(group.rows, readX, readY);
      const extent = calculateSampleExtent(operation, pairs);
      const model = regression.fit(pairs, { extent });
      const sampleCount = operation.params.sampleCount ?? DEFAULT_SMOOTH_SAMPLE_COUNT;
      const attachSource = prepareSampleProvenance(group.rows, context);
      for (const x of linearSamplesOf(extent, sampleCount)) {
        output.push(
          attachSource({
            ...group.values,
            [operation.params.xAs]: x,
            [operation.params.yAs]: model.predict(x),
          }),
        );
      }
    } catch (cause) {
      const reason = cause instanceof RetikzDataError ? `: ${cause.message}` : '';
      throw new RetikzDataError(
        `data: smooth transform ${method.kind} regression failed for group ${groupSummaryOf(operation, group.values)}${reason}`,
        {
          cause,
          ...(cause instanceof RetikzDataError
            ? {
                code: cause.code,
                ...(cause.details.regressionMethod === undefined
                  ? {}
                  : { regressionMethod: cause.details.regressionMethod }),
              }
            : {}),
        },
      );
    }
  }

  return output;
};
