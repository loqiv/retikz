import type { DataRecord } from '../_shared';
import { prepareFieldReader, readFieldPath } from '../model';
import type { IRDataOrderBy } from './schema';
import { DataSortOrder } from './schema';

/** 判断排序值是否缺失或为非有限数值 */
const isMissingSortValue = (value: unknown): boolean =>
  value === undefined || value === null || (typeof value === 'number' && !Number.isFinite(value));

/** 比较已读取的字段值，避免排序期间重复解析同一路径 */
const compareValues = (va: unknown, vb: unknown, order: DataSortOrder): number => {
  const aMissing = isMissingSortValue(va);
  const bMissing = isMissingSortValue(vb);
  if (aMissing || bMissing) {
    if (aMissing && bMissing) return 0;
    return aMissing ? 1 : -1;
  }

  let compared: number;
  if (typeof va === 'number' && typeof vb === 'number') {
    compared = va - vb;
  } else if (typeof va === 'number' || typeof vb === 'number') {
    compared = typeof va === 'number' ? -1 : 1;
  } else if (typeof va === 'string' && typeof vb === 'string') {
    compared = va < vb ? -1 : va > vb ? 1 : 0;
  } else {
    const sa = String(va);
    const sb = String(vb);
    compared = sa < sb ? -1 : sa > sb ? 1 : 0;
  }

  return order === DataSortOrder.Descending ? -compared : compared;
};

/**
 * 按指定字段路径和排序方向比较两行数据
 * @description 缺失值与非有限数字（如 `NaN`、`Infinity`）始终排在有效值之后；升序时有限数字按数值排列在字符串之前，字符串按字典序排列，降序反转有效值的顺序
 * @param a 左侧数据行
 * @param b 右侧数据行
 * @param path 字段名或点分路径
 * @param order 排序方向；省略时按 `DataSortOrder.Ascending` 升序
 * @returns 负数表示 `a` 在前，正数表示 `b` 在前，`0` 表示顺序等价
 */
export const compareRowsByFieldPath = (
  a: DataRecord,
  b: DataRecord,
  path: string,
  order: DataSortOrder = DataSortOrder.Ascending,
): number => compareValues(readFieldPath(a, path), readFieldPath(b, path), order);

/** ⚡大批量纯字符串稳定排序（MSD 257 桶分桶，最多下钻 3 层）：跳过共享前缀并保持等值稳定序，遇非 Latin-1 字符即时回退 V8 TimSort */
const msdSortStringEntries = (
  entries: Array<{ row: DataRecord; value: unknown }>,
  offset: number,
  maxDepth: number,
  descending: boolean,
  output: Array<DataRecord>,
  writeOffset: number,
): number => {
  const length = entries.length;
  if (length === 0) return writeOffset;
  if (length === 1) {
    output[writeOffset] = entries[0].row;
    return writeOffset + 1;
  }

  const direction = descending ? -1 : 1;
  if (length <= 64 || maxDepth === 0) {
    entries.sort((a, b) => {
      const va = a.value as string;
      const vb = b.value as string;
      return va < vb ? -direction : va > vb ? direction : 0;
    });
    for (const entry of entries) output[writeOffset++] = entry.row;
    return writeOffset;
  }

  // 槽 0 存放已结束的较短字符串，槽 1..256 对应 charCode 0..255
  const buckets = new Array<Array<{ row: DataRecord; value: unknown }> | undefined>(257);
  let minBucket = 257;
  let maxBucket = -1;

  for (const entry of entries) {
    const str = entry.value as string;
    let bucketIndex: number;
    if (offset >= str.length) {
      bucketIndex = 0;
    } else {
      const code = str.charCodeAt(offset);
      if (code >= 256) {
        entries.sort((a, b) => {
          const va = a.value as string;
          const vb = b.value as string;
          return va < vb ? -direction : va > vb ? direction : 0;
        });
        for (const item of entries) output[writeOffset++] = item.row;
        return writeOffset;
      }
      bucketIndex = code + 1;
    }

    let bucket = buckets[bucketIndex];
    if (bucket === undefined) {
      bucket = [entry];
      buckets[bucketIndex] = bucket;
      if (bucketIndex < minBucket) minBucket = bucketIndex;
      if (bucketIndex > maxBucket) maxBucket = bucketIndex;
    } else {
      bucket.push(entry);
    }
  }

  let cursor = writeOffset;
  if (descending) {
    for (let b = maxBucket; b >= minBucket; b--) {
      const bucket = buckets[b];
      if (bucket === undefined) continue;
      if (b === 0) {
        for (const item of bucket) output[cursor++] = item.row;
      } else {
        cursor = msdSortStringEntries(bucket, offset + 1, maxDepth - 1, true, output, cursor);
      }
    }
  } else {
    for (let b = minBucket; b <= maxBucket; b++) {
      const bucket = buckets[b];
      if (bucket === undefined) continue;
      if (b === 0) {
        for (const item of bucket) output[cursor++] = item.row;
      } else {
        cursor = msdSortStringEntries(bucket, offset + 1, maxDepth - 1, false, output, cursor);
      }
    }
  }
  return cursor;
};

/** ⚡单键稳定排序：一次预提取并分离缺失值，按纯数值 / 纯字符串（大批量走共享前缀跳过 + MSD 分桶）/ 混合类型选择最优路径 */
export const sortRowsByField = (
  rows: Array<DataRecord>,
  field: string,
  order: DataSortOrder = DataSortOrder.Ascending,
): Array<DataRecord> => {
  if (rows.length <= 1) return [...rows];

  const read = prepareFieldReader(field);
  const valid: Array<{ row: DataRecord; value: unknown }> = [];
  const missing: Array<DataRecord> = [];
  let allNumeric = true;
  let allString = true;
  let firstString: string | undefined;
  let sharedPrefix = 0;

  for (const row of rows) {
    const value = read(row);
    if (value === undefined || value === null) {
      missing.push(row);
      continue;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        missing.push(row);
        continue;
      }
      allString = false;
    } else if (typeof value === 'string') {
      allNumeric = false;
      if (allString) {
        if (firstString === undefined) {
          firstString = value;
          sharedPrefix = value.length;
        } else if (sharedPrefix > 0) {
          const limit = value.length < sharedPrefix ? value.length : sharedPrefix;
          let matched = 0;
          while (matched < limit && value.charCodeAt(matched) === firstString.charCodeAt(matched)) matched++;
          sharedPrefix = matched;
        }
      }
    } else {
      allNumeric = false;
      allString = false;
    }
    valid.push({ row, value });
  }

  const output = new Array<DataRecord>(rows.length);
  const descending = order === DataSortOrder.Descending;
  const direction = descending ? -1 : 1;

  if (allString && valid.length >= 256) {
    let outIndex = msdSortStringEntries(valid, sharedPrefix, 3, descending, output, 0);
    for (const row of missing) output[outIndex++] = row;
    return output;
  }

  if (allNumeric) {
    valid.sort((a, b) => direction * ((a.value as number) - (b.value as number)));
  } else if (allString) {
    valid.sort((a, b) => {
      const va = a.value as string;
      const vb = b.value as string;
      return va < vb ? -direction : va > vb ? direction : 0;
    });
  } else {
    valid.sort((a, b) => compareValues(a.value, b.value, order));
  }

  let outIndex = 0;
  for (const entry of valid) output[outIndex++] = entry.row;
  for (const row of missing) output[outIndex++] = row;
  return output;
};

/** 预提取多字段排序键的比较项，携带原始下标以支持稳定选择与稳定排序 */
type PrecomputedOrderEntry = {
  row: DataRecord;
  index: number;
  keys: Array<unknown>;
};

/** 比较两条已预提取排序键的记录；所有键相等时以原始下标打破平局以保持稳定序 */
const comparePrecomputedEntries = (
  left: PrecomputedOrderEntry,
  right: PrecomputedOrderEntry,
  orders: ReadonlyArray<DataSortOrder>,
): number => {
  for (let i = 0; i < orders.length; i++) {
    const compared = compareValues(left.keys[i], right.keys[i], orders[i]);
    if (compared !== 0) return compared;
  }
  return left.index - right.index;
};

/** ⚡按多字段 `orderBy` 规则稳定排序：Schwartzian 预提取键值，避免比较器内重复路径解析 */
export const orderRows = (rows: Array<DataRecord>, orderBy?: Array<IRDataOrderBy>): Array<DataRecord> => {
  if (rows.length <= 1 || orderBy === undefined || orderBy.length === 0) return [...rows];
  if (orderBy.length === 1) return sortRowsByField(rows, orderBy[0].field, orderBy[0].order);

  const keyCount = orderBy.length;
  const readers = orderBy.map(item => prepareFieldReader(item.field));
  const orders = orderBy.map(item => item.order ?? DataSortOrder.Ascending);
  const entries = new Array<PrecomputedOrderEntry>(rows.length);

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const keys = new Array<unknown>(keyCount);
    for (let k = 0; k < keyCount; k++) keys[k] = readers[k](row);
    entries[rowIndex] = { row, index: rowIndex, keys };
  }

  entries.sort((left, right) => comparePrecomputedEntries(left, right, orders));
  return entries.map(entry => entry.row);
};

/** ⚡按多字段 `orderBy` 稳定选出排序后第 `targetIndex` 行：首尾走 O(n) 单遍扫描，一般下标走 O(n) 稳定 Quickselect */
export const selectNthOrderedRow = (
  rows: Array<DataRecord>,
  orderBy: Array<IRDataOrderBy>,
  targetIndex: number,
): DataRecord | undefined => {
  const length = rows.length;
  if (targetIndex < 0 || targetIndex >= length) return undefined;
  if (length === 1 || orderBy.length === 0) return rows[targetIndex];

  const keyCount = orderBy.length;
  const readers = orderBy.map(item => prepareFieldReader(item.field));
  const orders = orderBy.map(item => item.order ?? DataSortOrder.Ascending);

  // 首行 / 末行无需构建全量数组，O(n) 单遍线性比较并保持等值稳定序
  if (targetIndex === 0 || targetIndex === length - 1) {
    const pickMax = targetIndex === length - 1;
    let bestRow = rows[0];
    let bestKeys = new Array<unknown>(keyCount);
    for (let k = 0; k < keyCount; k++) bestKeys[k] = readers[k](bestRow);
    let candidateKeys = new Array<unknown>(keyCount);

    for (let rowIndex = 1; rowIndex < length; rowIndex++) {
      const row = rows[rowIndex];
      let compared = 0;
      for (let k = 0; k < keyCount; k++) {
        const value = readers[k](row);
        candidateKeys[k] = value;
        if (compared === 0) compared = compareValues(value, bestKeys[k], orders[k]);
        else break;
      }

      const isBetter = pickMax ? compared >= 0 : compared < 0;
      if (isBetter) {
        // 补齐剩余键以供后续比较
        for (let k = 0; k < keyCount; k++) candidateKeys[k] = readers[k](row);
        bestRow = row;
        const swap = bestKeys;
        bestKeys = candidateKeys;
        candidateKeys = swap;
      }
    }

    return bestRow;
  }

  // 一般下标：预提取键后使用三数取中 Hoare Quickselect，期望 O(n)
  const entries = new Array<PrecomputedOrderEntry>(length);
  for (let rowIndex = 0; rowIndex < length; rowIndex++) {
    const row = rows[rowIndex];
    const keys = new Array<unknown>(keyCount);
    for (let k = 0; k < keyCount; k++) keys[k] = readers[k](row);
    entries[rowIndex] = { row, index: rowIndex, keys };
  }

  let left = 0;
  let right = length - 1;
  while (left < right) {
    const mid = (left + right) >>> 1;
    if (comparePrecomputedEntries(entries[mid], entries[left], orders) < 0) {
      const tmp = entries[left];
      entries[left] = entries[mid];
      entries[mid] = tmp;
    }
    if (comparePrecomputedEntries(entries[right], entries[left], orders) < 0) {
      const tmp = entries[left];
      entries[left] = entries[right];
      entries[right] = tmp;
    }
    if (comparePrecomputedEntries(entries[right], entries[mid], orders) < 0) {
      const tmp = entries[mid];
      entries[mid] = entries[right];
      entries[right] = tmp;
    }
    const pivot = entries[mid];
    let i = left - 1;
    let j = right + 1;
    for (;;) {
      do i++;
      while (comparePrecomputedEntries(entries[i], pivot, orders) < 0);
      do j--;
      while (comparePrecomputedEntries(entries[j], pivot, orders) > 0);
      if (i >= j) break;
      const tmp = entries[i];
      entries[i] = entries[j];
      entries[j] = tmp;
    }
    if (targetIndex <= j) right = j;
    else left = j + 1;
  }

  return entries[targetIndex].row;
};
