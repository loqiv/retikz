import type { DataRecord } from '../_shared';
import { prepareFieldReader } from '../model';
import { DataSortOrder } from '../order';

/** 分位区间（`quantile-band`）外扩围栏与须线时的默认倍率（1.5），围栏范围为 `[lower - factor * spread, upper + factor * spread]` */
const DEFAULT_QUANTILE_BAND_SPREAD_FACTOR = 1.5;

/** ⚡三数取中 Hoare Quickselect：原地将第 `targetIndex` 小元素就位，处理全等/有序数组均为 O(n) */
export const quickselectInPlace = (
  values: Array<number>,
  targetIndex: number,
  leftBound = 0,
  rightBound = values.length - 1,
): number => {
  let left = leftBound;
  let right = rightBound;

  while (left < right) {
    const mid = (left + right) >>> 1;
    if (values[mid] < values[left]) {
      const tmp = values[left];
      values[left] = values[mid];
      values[mid] = tmp;
    }
    if (values[right] < values[left]) {
      const tmp = values[left];
      values[left] = values[right];
      values[right] = tmp;
    }
    if (values[right] < values[mid]) {
      const tmp = values[mid];
      values[mid] = values[right];
      values[right] = tmp;
    }

    const pivot = values[mid];
    let i = left - 1;
    let j = right + 1;
    for (;;) {
      do i++;
      while (values[i] < pivot);
      do j--;
      while (values[j] > pivot);
      if (i >= j) break;
      const tmp = values[i];
      values[i] = values[j];
      values[j] = tmp;
    }

    if (targetIndex <= j) right = j;
    else left = j + 1;
  }

  return values[targetIndex];
};

/** ⚡原地用 Quickselect 在线性时间内求指定概率的分位点（会重排传入数组） */
export const calculateQuantileInPlace = (values: Array<number>, p: number): number => {
  const length = values.length;
  if (length === 0) return NaN;
  if (length === 1) return values[0];

  const index = (length - 1) * p;
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const lower = quickselectInPlace(values, lo, 0, length - 1);
  if (lo === hi) return lower;

  // lo 右侧元素均 >= lower，hi = lo + 1 即右侧最小值，单遍线性扫描即可
  let upper = values[lo + 1];
  for (let i = lo + 2; i < length; i++) {
    if (values[i] < upper) upper = values[i];
  }
  const weight = index - lo;
  return lower * (1 - weight) + upper * weight;
};

/** ⚡计算中位数：用 Quickselect 在 O(n) 时间内完成，避免 O(n log n) 全量排序 */
export const calculateMedian = (values: Array<number>): number => {
  const length = values.length;
  if (length === 0) return NaN;
  if (length === 1) return values[0];

  const work = values.slice();
  const middle = Math.floor(length / 2);
  const upper = quickselectInPlace(work, middle, 0, length - 1);
  if (length % 2 === 1) return upper;

  let lower = work[0];
  for (let i = 1; i < middle; i++) {
    if (work[i] > lower) lower = work[i];
  }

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

/** ⚡复制数组并用 Quickselect 在 O(n) 时间内计算指定分位点，不修改原数组；空数组返回 `NaN` */
export const calculateQuantile = (values: Array<number>, p: number): number =>
  calculateQuantileInPlace(values.slice(), p);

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

/** ⚡在原地划分多组目标下标后按线性插值读取分位点，避免 O(n log n) 全量排序 */
const selectOrderStatisticsInPlace = (values: Array<number>, targets: Array<number>): void => {
  if (targets.length === 0) return;
  targets.sort((a, b) => a - b);

  const unique: Array<number> = [targets[0]];
  for (let i = 1; i < targets.length; i++) {
    if (targets[i] !== targets[i - 1]) unique.push(targets[i]);
  }

  const partitionRange = (left: number, right: number, tStart: number, tEnd: number): void => {
    if (tStart > tEnd || left >= right) return;
    const tMid = (tStart + tEnd) >>> 1;
    const target = unique[tMid];
    quickselectInPlace(values, target, left, right);
    partitionRange(left, target - 1, tStart, tMid - 1);
    partitionRange(target + 1, right, tMid + 1, tEnd);
  };

  partitionRange(0, values.length - 1, 0, unique.length - 1);
};

/** ⚡计算分位区间统计：按所需分位点批量 Quickselect 达 O(n)，避免 O(n log n) 全量排序与中间数组过滤 */
export const calculateQuantileBandStats = (
  rows: Array<DataRecord>,
  field: string,
  lowerP: number,
  upperP: number,
  extraPs: ReadonlyArray<number> = [],
): {
  values: Array<number>;
  lower: number;
  upper: number;
  spread: number;
  min: number;
  max: number;
  count: number;
  extraValues: Array<number>;
} => {
  const values = finiteFieldValuesOf(rows, field);
  const count = values.length;
  if (count === 0) {
    return {
      values,
      lower: NaN,
      upper: NaN,
      spread: NaN,
      min: NaN,
      max: NaN,
      count: 0,
      extraValues: extraPs.map(() => NaN),
    };
  }

  let min = values[0];
  let max = values[0];
  for (let i = 1; i < count; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }

  if (count === 1) {
    return {
      values,
      lower: values[0],
      upper: values[0],
      spread: 0,
      min,
      max,
      count: 1,
      extraValues: extraPs.map(() => values[0]),
    };
  }

  const allPs = [lowerP, upperP, ...extraPs];
  const targets: Array<number> = [];
  for (const p of allPs) {
    const idx = (count - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    targets.push(lo);
    if (hi !== lo) targets.push(hi);
  }
  selectOrderStatisticsInPlace(values, targets);

  const readQuantile = (p: number): number => {
    const idx = (count - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return values[lo];
    const weight = idx - lo;
    return values[lo] * (1 - weight) + values[hi] * weight;
  };

  const lower = readQuantile(lowerP);
  const upper = readQuantile(upperP);
  const extraValues = extraPs.map(readQuantile);

  return {
    values,
    lower,
    upper,
    spread: upper - lower,
    min,
    max,
    count,
    extraValues,
  };
};

/** ⚡单遍扫描求闭区间 `[lower, upper]` 内数值极值，避免构造过滤中间数组 */
export const calculateExtentWithin = (
  values: Array<number>,
  lower: number,
  upper: number,
): { min: number; max: number } => {
  let min = Infinity;
  let max = -Infinity;

  for (const value of values) {
    if (value >= lower && value <= upper) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }

  return min === Infinity ? { min: NaN, max: NaN } : { min, max };
};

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
    if (typeof value === 'number' && Number.isFinite(value)) entries.push({ row, value });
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
    if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
  }

  return values;
};
