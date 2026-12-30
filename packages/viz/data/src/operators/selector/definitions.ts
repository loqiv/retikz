import type { DataRecord } from '../../_shared';
import { prepareFieldReader } from '../../model';
import { DataSortOrder, selectNthOrderedRow } from '../../order';
import {
  calculateQuantileBandStats,
  finiteFieldValuesOf,
  quickselectInPlace,
  rankedByNumericField,
  spreadFactorOf,
} from '../statistics';
import type { AnyDataSelectorDefinition, AnyDataSelectorImplementation, RowSelection } from './contract';
import { defineDataSelector, defineDataSelectorImplementation } from './contract';
import { BUILTIN_SELECTOR_OPERATION_SCHEMAS, BuiltinSelectorOperationKind, DataSelectorTiePolicy } from './schema';

/** ⚡按数值字段排名截取前 N 行：小 N 场景用 O(n) 数值 Quickselect 找阈值再单遍收集，保留 `first`/`last`/`all` 稳定并列语义 */
const selectTopBottomRows = (
  rows: Array<DataRecord>,
  operation: { by: string; n: number; tie?: DataSelectorTiePolicy },
  direction: DataSortOrder,
): Array<RowSelection> => {
  const k = operation.n;
  if (k * 4 < rows.length) {
    const values = finiteFieldValuesOf(rows, operation.by);
    const validCount = values.length;
    if (validCount === 0) return [];
    if (k < validCount) {
      const descending = direction === DataSortOrder.Descending;
      const targetIndex = descending ? validCount - k : k - 1;
      const threshold = quickselectInPlace(values, targetIndex, 0, validCount - 1);
      const read = prepareFieldReader(operation.by);
      const strictlyBetter: Array<{ row: DataRecord; value: number }> = [];
      const atThreshold: Array<DataRecord> = [];

      for (const row of rows) {
        const value = read(row);
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        if (descending ? value > threshold : value < threshold) strictlyBetter.push({ row, value });
        else if (value === threshold) atThreshold.push(row);
      }

      const sign = descending ? -1 : 1;
      strictlyBetter.sort((a, b) => sign * (a.value - b.value));
      const needed = k - strictlyBetter.length;
      const selected: Array<DataRecord> = strictlyBetter.map(entry => entry.row);
      if (operation.tie === DataSelectorTiePolicy.All) {
        for (const row of atThreshold) selected.push(row);
      } else if (operation.tie === DataSelectorTiePolicy.Last) {
        const start = Math.max(0, atThreshold.length - needed);
        for (let i = start; i < atThreshold.length; i++) selected.push(atThreshold[i]);
      } else {
        const end = Math.min(needed, atThreshold.length);
        for (let i = 0; i < end; i++) selected.push(atThreshold[i]);
      }
      return selected.map((row, index) => ({ row, rank: index + 1 }));
    }
  }

  const ranked = rankedByNumericField(rows, operation.by, direction);
  const selected = ranked.slice(0, k);

  if (selected.length > 0 && ranked.length > selected.length) {
    const read = prepareFieldReader(operation.by);
    const threshold = read(selected[selected.length - 1]);

    if (operation.tie === DataSelectorTiePolicy.All) {
      for (let index = k; index < ranked.length; index++) {
        const row = ranked[index];
        if (read(row) !== threshold) break;
        selected.push(row);
      }
    } else if (operation.tie === DataSelectorTiePolicy.Last) {
      let tieEnd = k;
      while (tieEnd < ranked.length && read(ranked[tieEnd]) === threshold) tieEnd++;

      if (tieEnd > k) {
        let tieStart = selected.length - 1;
        while (tieStart > 0 && read(selected[tieStart - 1]) === threshold) tieStart--;

        const needed = k - tieStart;
        for (let offset = 0; offset < needed; offset++) {
          selected[tieStart + offset] = ranked[tieEnd - needed + offset];
        }
      }
    }
  }

  return selected.map((row, index) => ({ row, rank: index + 1 }));
};

/** 单遍扫描找出数值字段最小或最大的行，并按 `first` / `last` / `all` 处理并列极值 */
const selectNumericExtremum = (
  rows: Array<DataRecord>,
  by: string,
  tie: DataSelectorTiePolicy | undefined,
  findMax: boolean,
): Array<{ row: DataRecord; rank: number }> => {
  const read = prepareFieldReader(by);
  let bestValue = findMax ? -Infinity : Infinity;
  let bestRow: DataRecord | undefined;
  let allBest: Array<DataRecord> | undefined;

  for (const row of rows) {
    const value = read(row);
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;

    if (bestRow === undefined || (findMax ? value > bestValue : value < bestValue)) {
      bestValue = value;
      bestRow = row;
      if (tie === DataSelectorTiePolicy.All) allBest = [row];
    } else if (value === bestValue) {
      if (tie === DataSelectorTiePolicy.All) allBest!.push(row);
      else if (tie === DataSelectorTiePolicy.Last) bestRow = row;
    }
  }

  if (bestRow === undefined) return [];
  if (tie === DataSelectorTiePolicy.All && allBest !== undefined) {
    return allBest.map((row, index) => ({ row, rank: index + 1 }));
  }
  return [{ row: bestRow, rank: 1 }];
};

/** `min` 选择器语义定义：选出数值字段最小的原始行 */
const minSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Min,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Min,
  inputFields: operation => [operation.by],
});

/** `min` 选择器内置实现：单遍扫描取最小值行并处理并列策略 */
const minSelectorImplementation = defineDataSelectorImplementation({
  definition: minSelectorDefinition,
  select: (rows, operation) => selectNumericExtremum(rows, operation.by, operation.tie, false),
});

/** `max` 选择器语义定义：选出数值字段最大的原始行 */
const maxSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Max,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Max,
  inputFields: operation => [operation.by],
});

/** `max` 选择器内置实现：单遍扫描取最大值行并处理并列策略 */
const maxSelectorImplementation = defineDataSelectorImplementation({
  definition: maxSelectorDefinition,
  select: (rows, operation) => selectNumericExtremum(rows, operation.by, operation.tie, true),
});

/** `first` 选择器语义定义：选出当前顺序或显式排序后的首行 */
const firstSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.First,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.First,
  inputFields: operation => operation.orderBy?.map(order => order.field) ?? [],
});

/** ⚡`first` 选择器内置实现：空输入返回空数组，显式排序时走 O(n) 稳定最小值扫描 */
const firstSelectorImplementation = defineDataSelectorImplementation({
  definition: firstSelectorDefinition,
  select: (rows, operation) => {
    if (rows.length === 0) return [];
    if (operation.orderBy === undefined || operation.orderBy.length === 0) return [{ row: rows[0], rank: 1 }];
    const row = selectNthOrderedRow(rows, operation.orderBy, 0);
    return row === undefined ? [] : [{ row, rank: 1 }];
  },
});

/** `last` 选择器语义定义：选出当前顺序或显式排序后的末行 */
const lastSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Last,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Last,
  inputFields: operation => operation.orderBy?.map(order => order.field) ?? [],
});

/** ⚡`last` 选择器内置实现：空输入返回空数组，显式排序时走 O(n) 稳定最大值扫描 */
const lastSelectorImplementation = defineDataSelectorImplementation({
  definition: lastSelectorDefinition,
  select: (rows, operation) => {
    if (rows.length === 0) return [];
    if (operation.orderBy === undefined || operation.orderBy.length === 0)
      return [{ row: rows[rows.length - 1], rank: 1 }];
    const row = selectNthOrderedRow(rows, operation.orderBy, rows.length - 1);
    return row === undefined ? [] : [{ row, rank: 1 }];
  },
});

/** `top` 选择器语义定义：按数值字段降序选出前 N 行 */
const topSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Top,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Top,
  inputFields: operation => [operation.by],
});

/** `top` 选择器内置实现：降序排名后截取前 N 行并按策略处理边界并列 */
const topSelectorImplementation = defineDataSelectorImplementation({
  definition: topSelectorDefinition,
  select: (rows, operation) => selectTopBottomRows(rows, operation, DataSortOrder.Descending),
});

/** `bottom` 选择器语义定义：按数值字段升序选出前 N 行 */
const bottomSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Bottom,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Bottom,
  inputFields: operation => [operation.by],
});

/** `bottom` 选择器内置实现：升序排名后截取前 N 行并按策略处理边界并列 */
const bottomSelectorImplementation = defineDataSelectorImplementation({
  definition: bottomSelectorDefinition,
  select: (rows, operation) => selectTopBottomRows(rows, operation, DataSortOrder.Ascending),
});

/** `nth` 选择器语义定义：按稳定排序选出指定零基下标行 */
const nthSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.Nth,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Nth,
  inputFields: operation => operation.orderBy.map(order => order.field),
});

/** ⚡`nth` 选择器内置实现：通过 O(n) 稳定选择直接定位目标下标，免去 O(n log n) 全量排序 */
const nthSelectorImplementation = defineDataSelectorImplementation({
  definition: nthSelectorDefinition,
  select: (rows, operation) => {
    if (operation.index >= rows.length) return [];
    const row = selectNthOrderedRow(rows, operation.orderBy, operation.index);
    return row === undefined ? [] : [{ row, rank: operation.index + 1 }];
  },
});

/** `outside-quantile-band` 选择器语义定义：选出落在分位区间或外扩围栏之外的原始行 */
const outsideQuantileBandSelectorDefinition = defineDataSelector({
  kind: BuiltinSelectorOperationKind.OutsideQuantileBand,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.OutsideQuantileBand,
  inputFields: operation => [operation.field],
});

/** `outside-quantile-band` 选择器内置实现：按分位上下界或外扩围栏筛出越界数值行 */
const outsideQuantileBandSelectorImplementation = defineDataSelectorImplementation({
  definition: outsideQuantileBandSelectorDefinition,
  select: (rows, operation) => {
    const stats = calculateQuantileBandStats(rows, operation.field, operation.lowerP, operation.upperP);
    if (stats.count === 0) return [];

    const boundary = operation.boundary ?? { kind: 'band' };
    const factor = boundary.kind === 'spread' ? spreadFactorOf(boundary.factor) : 0;
    const lower = boundary.kind === 'spread' ? stats.lower - factor * stats.spread : stats.lower;
    const upper = boundary.kind === 'spread' ? stats.upper + factor * stats.spread : stats.upper;
    const read = prepareFieldReader(operation.field);
    const selected: Array<{ row: DataRecord; rank: number }> = [];

    for (const row of rows) {
      const value = read(row);
      if (typeof value === 'number' && Number.isFinite(value) && (value < lower || value > upper)) {
        selected.push({ row, rank: selected.length + 1 });
      }
    }

    return selected;
  },
});

/** 内置行选择器语义定义列表，与自定义选择器共用同一注册与分派流程 */
export const BUILTIN_DATA_SELECTORS: ReadonlyArray<AnyDataSelectorDefinition> = [
  minSelectorDefinition,
  maxSelectorDefinition,
  firstSelectorDefinition,
  lastSelectorDefinition,
  topSelectorDefinition,
  bottomSelectorDefinition,
  nthSelectorDefinition,
  outsideQuantileBandSelectorDefinition,
];

/** 内置行选择器同步计算实现列表 */
export const BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS: ReadonlyArray<AnyDataSelectorImplementation> = [
  minSelectorImplementation,
  maxSelectorImplementation,
  firstSelectorImplementation,
  lastSelectorImplementation,
  topSelectorImplementation,
  bottomSelectorImplementation,
  nthSelectorImplementation,
  outsideQuantileBandSelectorImplementation,
];
