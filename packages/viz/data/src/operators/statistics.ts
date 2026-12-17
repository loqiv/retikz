import { isFiniteNumber } from '@retikz/math';

import { prepareFieldReader } from '../model';
import { DataSortOrder } from '../order';
import type { DataRecord } from '../shared';

/**
 * 分位区间（`quantile-band`）按区间宽度外扩围栏与须线时的默认倍率（即常见箱线图 `1.5 × IQR` 中的 `1.5`）
 * @description 外扩围栏范围为 `[lower - factor * spread, upper + factor * spread]`，其中 `spread = upper - lower`
 */
const DEFAULT_QUANTILE_BAND_SPREAD_FACTOR = 1.5;

/** 计算中位数；输入为空数组时返回 `NaN` */
export const calculateMedian = (values: Array<number>): number => {
  if (values.length === 0) return NaN;

  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];

  const lower = sorted[middle - 1];
  const upper = sorted[middle];

  return Math.sign(lower) === Math.sign(upper) ? lower + (upper - lower) / 2 : lower / 2 + upper / 2;
};

/** 计算有限数值的算术平均数；输入为空返回 `NaN`，直接求和溢出时先按最大绝对值缩放再求均值 */
export const calculateMean = (values: Array<number>): number => {
  if (values.length === 0) return NaN;

  let sum = 0;

  for (const value of values) sum += value;
  if (Number.isFinite(sum)) return sum / values.length;

  let scale = 0;

  for (const value of values) scale = Math.max(scale, Math.abs(value));
  let normalizedSum = 0;

  for (const value of values) normalizedSum += value / scale;

  return (normalizedSum / values.length) * scale;
};

/** 在已升序排列的数值数组上按线性插值计算分位点；空数组返回 `NaN` */
export const calculateSortedQuantile = (sorted: Array<number>, p: number): number => {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];

  const index = (sorted.length - 1) * p;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  if (lo === hi) return sorted[lo];

  const weight = index - lo;

  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
};

/** 复制并排序数值数组后计算指定分位点，不修改原数组；空数组返回 `NaN` */
export const calculateQuantile = (values: Array<number>, p: number): number =>
  calculateSortedQuantile(
    [...values].sort((a, b) => a - b),
    p,
  );

/** 单遍扫描求有限数值数组的最小值、最大值和样本数；空数组时 `min` 与 `max` 均返回 `NaN` */
export const calculateFiniteExtent = (values: Array<number>): { min: number; max: number; count: number } => {
  if (values.length === 0) return { min: NaN, max: NaN, count: 0 };

  let min = values[0];
  let max = values[0];

  for (let index = 1; index < values.length; index++) {
    const value = values[index];
    if (value < min) min = value;
    if (value > max) max = value;
  }

  return { min, max, count: values.length };
};

/** 解析分位区间外扩围栏的倍率，未传入时回落到默认值 `1.5` */
export const spreadFactorOf = (factor: number | undefined): number => factor ?? DEFAULT_QUANTILE_BAND_SPREAD_FACTOR;

/** 计算字段在 `[lowerP, upperP]` 间的分位上下界、区间宽度 `spread` 及全量极值，供分位区间归约与越界行筛选共用 */
export const calculateQuantileBandStats = (
  rows: Array<DataRecord>,
  field: string,
  lowerP: number,
  upperP: number,
): {
  sortedValues: Array<number>;
  lower: number;
  upper: number;
  spread: number;
  min: number;
  max: number;
  count: number;
} => {
  const sortedValues = finiteFieldValuesOf(rows, field).sort((a, b) => a - b);
  const lower = calculateSortedQuantile(sortedValues, lowerP);
  const upper = calculateSortedQuantile(sortedValues, upperP);
  const count = sortedValues.length;

  return {
    sortedValues,
    lower,
    upper,
    spread: upper - lower,
    min: count === 0 ? NaN : sortedValues[0],
    max: count === 0 ? NaN : sortedValues[count - 1],
    count,
  };
};

/** 筛选落在闭区间 `[lower, upper]` 内的数值，用于确定外扩围栏内部的须线端点 */
export const valuesWithin = (values: Array<number>, lower: number, upper: number): Array<number> =>
  values.filter(value => value >= lower && value <= upper);

/** 按指定数值字段稳定排序并过滤掉非有限数值行，返回有序的原始行列表 */
export const rankedByNumericField = (
  rows: Array<DataRecord>,
  field: string,
  direction: DataSortOrder,
): Array<DataRecord> => {
  const read = prepareFieldReader(field);
  const entries: Array<{ row: DataRecord; value: number }> = [];
  for (const row of rows) {
    const value = read(row);
    if (isFiniteNumber(value)) entries.push({ row, value });
  }
  const sign = direction === DataSortOrder.Ascending ? 1 : -1;
  return entries.sort((a, b) => sign * (a.value - b.value)).map(entry => entry.row);
};

/** 读取指定字段的有限数值序列，非数值、NaN 和无穷值会被跳过 */
export const finiteFieldValuesOf = (rows: Array<DataRecord>, field: string): Array<number> => {
  const read = prepareFieldReader(field);
  const values: Array<number> = [];

  for (const row of rows) {
    const value = read(row);
    if (isFiniteNumber(value)) values.push(value);
  }

  return values;
};
