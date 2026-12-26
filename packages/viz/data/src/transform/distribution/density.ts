import type { NumericRange } from '@retikz/math';

import type { DataRecord } from '../../_shared';
import { RetikzDataError } from '../../error';
import { calculateQuantileInPlace, finiteFieldValuesOf } from '../../operators';
import type { DataTransformContext } from '../contract';
import { groupRowsByFields, linearSamplesOf, prepareSampleProvenance } from '../shared';
import type { IRDataDensityTransform } from './schema';
import { DensityBandwidthKind } from './schema';

/** 核密度估计的默认等距采样点数 */
const DEFAULT_DENSITY_SAMPLE_COUNT = 64;

/** 未显式指定 `extent` 时，在样本范围两端各向外延伸的带宽倍数 */
const DENSITY_EXTENT_BANDWIDTH_FACTOR = 3;

/** 标准正态分布概率密度归一化常数 `1 / sqrt(2π)` */
const GAUSSIAN_NORMALIZER = 1 / Math.sqrt(2 * Math.PI);

/** 计算样本无偏标准差（分母为 `n - 1`） */
const calculateStandardDeviation = (values: ReadonlyArray<number>): number => {
  const n = values.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  let sqSum = 0;
  for (let i = 0; i < n; i++) {
    const diff = values[i] - mean;
    sqSum += diff * diff;
  }
  return Math.sqrt(sqSum / (n - 1));
};

/** ⚡按 Silverman 经验法则自动估算带宽：用原地 Quickselect 求 Q1/Q3 达 O(n)，免 O(n log n) 全量排序 */
const calculateSilvermanBandwidth = (values: Array<number>): number => {
  if (values.length < 2) {
    throw new RetikzDataError(
      'data: density transform with Silverman bandwidth requires at least two finite samples; pass an explicit bandwidth for single-value groups',
    );
  }

  const stdDev = calculateStandardDeviation(values);
  const q75 = calculateQuantileInPlace(values, 0.75);
  const q25 = calculateQuantileInPlace(values, 0.25);
  const iqr = q75 - q25;
  const robustScale = iqr > 0 ? Math.min(stdDev, iqr / 1.34) : stdDev;
  const bandwidth = 0.9 * robustScale * values.length ** (-1 / 5);
  if (!Number.isFinite(bandwidth) || bandwidth <= 0) {
    throw new RetikzDataError(
      'data: density transform could not compute a positive Silverman bandwidth; values may be identical, pass an explicit bandwidth',
    );
  }

  return bandwidth;
};

/** 解析核密度带宽：显式指定数值时直接采用，否则按 Silverman 法则自动估算 */
const calculateDensityBandwidth = (operation: IRDataDensityTransform, values: Array<number>): number => {
  if (operation.params.bandwidth?.kind === DensityBandwidthKind.Value) return operation.params.bandwidth.value;
  return calculateSilvermanBandwidth(values);
};

/** 确定核密度采样区间：未显式指定 `extent` 时，在观测极值两端各外扩 3 倍带宽 */
const calculateSampleExtent = (
  operation: IRDataDensityTransform,
  values: ReadonlyArray<number>,
  bandwidth: number,
): NumericRange => {
  if (operation.params.extent !== undefined) return operation.params.extent;

  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i++) {
    const value = values[i];
    if (value < min) min = value;
    if (value > max) max = value;
  }

  return [min - DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth, max + DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth];
};

/** 最小正规数的自然对数，低于此值时直接求指数会损失有效位。 */
const LOG_MIN_NORMAL = Math.log(Number.MIN_VALUE / Number.EPSILON);

/** 低于此值时，即使除以最小正带宽，高斯核密度也会舍入为零。 */
const LOG_MIN_KERNEL = 2 * Math.log(Number.MIN_VALUE);

/** 先按带宽标准化距离，避免极小带宽下平方倒数溢出。 */
const densityAt = (x: number, values: ReadonlyArray<number>, bandwidth: number, normFactor: number): number => {
  let sum = 0;
  let tail = 0;
  for (const value of values) {
    const distance = (x - value) / bandwidth;
    const exponent = -0.5 * distance * distance;
    if (exponent >= LOG_MIN_NORMAL) {
      sum += Math.exp(exponent);
    } else if (exponent >= LOG_MIN_KERNEL) {
      // 将远尾核值拆成两个相同因子，避免除以极小带宽前先下溢为零。
      const half = Math.exp(exponent / 2);
      tail += (half / bandwidth) * half;
    }
  }
  return (sum * normFactor) / bandwidth + tail * normFactor;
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
    const values = finiteFieldValuesOf(group.rows, operation.params.field);
    if (values.length === 0) {
      throw new RetikzDataError(`data: density transform field "${operation.params.field}" has no finite values`);
    }

    const bandwidth = calculateDensityBandwidth(operation, values);
    const extent = calculateSampleExtent(operation, values, bandwidth);
    const sampleCount = operation.params.sampleCount ?? DEFAULT_DENSITY_SAMPLE_COUNT;
    const normFactor = GAUSSIAN_NORMALIZER / values.length;

    const attachSource = prepareSampleProvenance(group.rows, context);
    return linearSamplesOf(extent, sampleCount).map(x =>
      attachSource({
        ...group.values,
        [operation.params.xAs]: x,
        [operation.params.densityAs]: densityAt(x, values, bandwidth, normFactor),
      }),
    );
  });
