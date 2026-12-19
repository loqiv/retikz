import { isFiniteNumber } from '@retikz/math';

import type { DataRecord } from '../../_shared';
import { RetikzDataError } from '../../error';
import { finiteFieldValuesOf, calculateSortedQuantile } from '../../operators';
import type { DataTransformContext } from '../contract';
import { DensityBandwidthKind } from './constants';
import type { IRDataDensityTransform } from './schema';
import { groupRowsByFields, linearSamplesOf, prepareSampleProvenance } from './shared';

/** 核密度估计的默认等距采样点数 */
const DEFAULT_DENSITY_SAMPLE_COUNT = 64;

/** 未显式指定 `extent` 时，在样本范围两端各向外延伸的带宽倍数 */
const DENSITY_EXTENT_BANDWIDTH_FACTOR = 3;

/** 标准正态分布概率密度归一化常数 `1 / sqrt(2π)` */
const GAUSSIAN_NORMALIZER = 1 / Math.sqrt(2 * Math.PI);

/** 计算样本无偏标准差（分母为 `n - 1`） */
const calculateStandardDeviation = (values: ReadonlyArray<number>): number => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
};

/** 按 Silverman 经验法则（取标准差与 `IQR / 1.34` 的较小值）自动估算带宽；样本不足或全相等时抛错 */
const calculateSilvermanBandwidth = (sortedValues: Array<number>): number => {
  if (sortedValues.length < 2) {
    throw new RetikzDataError(
      'data: density transform with Silverman bandwidth requires at least two finite samples; pass an explicit bandwidth for single-value groups',
    );
  }

  const stdDev = calculateStandardDeviation(sortedValues);
  const iqr = calculateSortedQuantile(sortedValues, 0.75) - calculateSortedQuantile(sortedValues, 0.25);
  const robustScale = iqr > 0 ? Math.min(stdDev, iqr / 1.34) : stdDev;
  const bandwidth = 0.9 * robustScale * sortedValues.length ** (-1 / 5);
  if (!isFiniteNumber(bandwidth) || bandwidth <= 0) {
    throw new RetikzDataError(
      'data: density transform could not compute a positive Silverman bandwidth; values may be identical, pass an explicit bandwidth',
    );
  }

  return bandwidth;
};

/** 解析核密度带宽：显式指定数值时直接采用，否则按 Silverman 法则自动估算 */
const calculateDensityBandwidth = (operation: IRDataDensityTransform, sortedValues: Array<number>): number => {
  if (operation.params.bandwidth?.kind === DensityBandwidthKind.Value) return operation.params.bandwidth.value;
  return calculateSilvermanBandwidth(sortedValues);
};

/** 确定核密度采样区间：未显式指定 `extent` 时，在观测极值两端各外扩 3 倍带宽 */
const calculateSampleExtent = (
  operation: IRDataDensityTransform,
  values: ReadonlyArray<number>,
  sorted: boolean,
  bandwidth: number,
): [number, number] => {
  if (operation.params.extent !== undefined) return operation.params.extent;

  let min: number;
  let max: number;
  if (sorted) {
    min = values[0];
    max = values[values.length - 1];
  } else {
    min = Infinity;
    max = -Infinity;
    for (const value of values) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }

  return [min - DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth, max + DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth];
};

/** 标准正态分布概率密度函数（高斯核函数） */
const gaussian = (value: number): number => GAUSSIAN_NORMALIZER * Math.exp(-0.5 * value * value);

/** 在位置 `x` 处计算所有样本点的高斯核密度估计均值 */
const densityAt = (x: number, values: ReadonlyArray<number>, bandwidth: number): number => {
  const sum = values.reduce((acc, value) => acc + gaussian((x - value) / bandwidth) / bandwidth, 0);
  return sum / values.length;
};

/** 提取 `density` 变换读取的输入字段（目标数值字段与可选分组字段） */
export const densityInputFields = (operation: IRDataDensityTransform): Array<string> => [
  operation.params.field,
  ...(operation.params.groupBy ?? []),
];

/** 按组执行一维高斯核密度估计，在采样区间内等距输出 `sampleCount` 行密度点 */
export const applyDensity = (
  rows: Array<DataRecord>,
  operation: IRDataDensityTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  groupRowsByFields(rows, operation.params.groupBy).flatMap(group => {
    const rawValues = finiteFieldValuesOf(group.rows, operation.params.field);
    if (rawValues.length === 0) {
      throw new RetikzDataError(`data: density transform field "${operation.params.field}" has no finite values`);
    }

    const needsSort = operation.params.bandwidth?.kind !== DensityBandwidthKind.Value;
    const values = needsSort ? rawValues.sort((a, b) => a - b) : rawValues;
    const bandwidth = calculateDensityBandwidth(operation, values);
    const extent = calculateSampleExtent(operation, values, needsSort, bandwidth);
    const sampleCount = operation.params.sampleCount ?? DEFAULT_DENSITY_SAMPLE_COUNT;

    const attachSource = prepareSampleProvenance(group.rows, context);
    return linearSamplesOf(extent, sampleCount).map(x =>
      attachSource({
        ...group.values,
        [operation.params.xAs]: x,
        [operation.params.densityAs]: densityAt(x, values, bandwidth),
      }),
    );
  });
