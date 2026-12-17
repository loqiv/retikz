import { isFiniteNumber } from '@retikz/math';

import { prepareFieldReader, readFieldPath } from '../../model';
import { DataSortOrder, orderRows } from '../../order';
import type { DataRecord } from '../../shared';
import { calculateQuantileBandStats, rankedByNumericField, spreadFactorOf } from '../statistics';
import type { AnyRowSelectorDefinition, AnySynchronousRowSelectorImplementation } from './contract';
import { defineRowSelector, defineRowSelectorImplementation } from './contract';
import { BUILTIN_SELECTOR_OPERATION_SCHEMAS, BuiltinSelectorOperationKind, RowSelectorTie } from './schema';

/** 从已排名的行中截取前 N 行，并按 `first` / `last` / `all` 策略处理与第 N 名数值并列的边界行 */
const selectTopBottomRows = (
  ranked: Array<DataRecord>,
  operation: { by: string; n: number; tie?: RowSelectorTie },
): Array<DataRecord> => {
  const selected = ranked.slice(0, operation.n);
  if (selected.length === 0 || ranked.length <= selected.length) return selected;

  const threshold = readFieldPath(selected[selected.length - 1], operation.by);
  if (operation.tie === RowSelectorTie.All) {
    for (let index = operation.n; index < ranked.length; index++) {
      const row = ranked[index];
      if (readFieldPath(row, operation.by) !== threshold) break;
      selected.push(row);
    }
  }

  if (operation.tie === RowSelectorTie.Last) {
    for (let index = operation.n; index < ranked.length; index++) {
      const row = ranked[index];
      if (readFieldPath(row, operation.by) !== threshold) break;
      selected[selected.length - 1] = row;
    }
  }

  return selected;
};

/** 单遍扫描找出数值字段最小或最大的行，并按 `first` / `last` / `all` 处理并列极值 */
const selectNumericExtremum = (
  rows: Array<DataRecord>,
  by: string,
  tie: RowSelectorTie | undefined,
  findMax: boolean,
): Array<{ row: DataRecord; rank: number }> => {
  let bestValue = findMax ? -Infinity : Infinity;
  let bestRow: DataRecord | undefined;
  let allBest: Array<DataRecord> | undefined;

  for (const row of rows) {
    const value = readFieldPath(row, by);
    if (!isFiniteNumber(value)) continue;

    if (bestRow === undefined || (findMax ? value > bestValue : value < bestValue)) {
      bestValue = value;
      bestRow = row;
      if (tie === RowSelectorTie.All) allBest = [row];
    } else if (value === bestValue) {
      if (tie === RowSelectorTie.All) allBest!.push(row);
      else if (tie === RowSelectorTie.Last) bestRow = row;
    }
  }

  if (bestRow === undefined) return [];
  if (tie === RowSelectorTie.All && allBest !== undefined) {
    return allBest.map((row, index) => ({ row, rank: index + 1 }));
  }
  return [{ row: bestRow, rank: 1 }];
};

/** `min` 选择器语义定义：选出数值字段最小的原始行 */
const minSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Min,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Min,
  inputFields: operation => [operation.by],
});

/** `min` 选择器内置实现：单遍扫描取最小值行并处理并列策略 */
const minSelectorImplementation = defineRowSelectorImplementation({
  definition: minSelectorDefinition,
  select: (rows, operation) => selectNumericExtremum(rows, operation.by, operation.tie, false),
});

/** `max` 选择器语义定义：选出数值字段最大的原始行 */
const maxSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Max,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Max,
  inputFields: operation => [operation.by],
});

/** `max` 选择器内置实现：单遍扫描取最大值行并处理并列策略 */
const maxSelectorImplementation = defineRowSelectorImplementation({
  definition: maxSelectorDefinition,
  select: (rows, operation) => selectNumericExtremum(rows, operation.by, operation.tie, true),
});

/** `first` 选择器语义定义：选出当前顺序或显式排序后的首行 */
const firstSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.First,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.First,
  inputFields: operation => operation.orderBy?.map(order => order.field) ?? [],
});

/** `first` 选择器内置实现：空输入返回空数组，未传 `orderBy` 时直接取第一行 */
const firstSelectorImplementation = defineRowSelectorImplementation({
  definition: firstSelectorDefinition,
  select: (rows, operation) => {
    if (rows.length === 0) return [];
    if (operation.orderBy === undefined || operation.orderBy.length === 0) return [{ row: rows[0], rank: 1 }];
    const ordered = orderRows(rows, operation.orderBy);
    return [{ row: ordered[0], rank: 1 }];
  },
});

/** `last` 选择器语义定义：选出当前顺序或显式排序后的末行 */
const lastSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Last,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Last,
  inputFields: operation => operation.orderBy?.map(order => order.field) ?? [],
});

/** `last` 选择器内置实现：空输入返回空数组，未传 `orderBy` 时直接取最后一行 */
const lastSelectorImplementation = defineRowSelectorImplementation({
  definition: lastSelectorDefinition,
  select: (rows, operation) => {
    if (rows.length === 0) return [];
    if (operation.orderBy === undefined || operation.orderBy.length === 0)
      return [{ row: rows[rows.length - 1], rank: 1 }];
    const ordered = orderRows(rows, operation.orderBy);
    return [{ row: ordered[ordered.length - 1], rank: 1 }];
  },
});

/** `top` 选择器语义定义：按数值字段降序选出前 N 行 */
const topSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Top,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Top,
  inputFields: operation => [operation.by],
});

/** `top` 选择器内置实现：降序排名后截取前 N 行并按策略处理边界并列 */
const topSelectorImplementation = defineRowSelectorImplementation({
  definition: topSelectorDefinition,
  select: (rows, operation) => {
    const ranked = rankedByNumericField(rows, operation.by, DataSortOrder.Descending);
    const selected = selectTopBottomRows(ranked, operation);
    return selected.map((row, index) => ({ row, rank: index + 1 }));
  },
});

/** `bottom` 选择器语义定义：按数值字段升序选出前 N 行 */
const bottomSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Bottom,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Bottom,
  inputFields: operation => [operation.by],
});

/** `bottom` 选择器内置实现：升序排名后截取前 N 行并按策略处理边界并列 */
const bottomSelectorImplementation = defineRowSelectorImplementation({
  definition: bottomSelectorDefinition,
  select: (rows, operation) => {
    const ranked = rankedByNumericField(rows, operation.by, DataSortOrder.Ascending);
    const selected = selectTopBottomRows(ranked, operation);
    return selected.map((row, index) => ({ row, rank: index + 1 }));
  },
});

/** `nth` 选择器语义定义：按稳定排序选出指定零基下标行 */
const nthSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.Nth,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.Nth,
  inputFields: operation => operation.orderBy.map(order => order.field),
});

/** `nth` 选择器内置实现：下标越界时返回空数组，否则稳定排序后取对应行 */
const nthSelectorImplementation = defineRowSelectorImplementation({
  definition: nthSelectorDefinition,
  select: (rows, operation) => {
    if (operation.index >= rows.length) return [];
    const ordered = orderRows(rows, operation.orderBy);
    return [{ row: ordered[operation.index], rank: operation.index + 1 }];
  },
});

/** `outside-quantile-band` 选择器语义定义：选出落在分位区间或外扩围栏之外的原始行 */
const outsideQuantileBandSelectorDefinition = defineRowSelector({
  kind: BuiltinSelectorOperationKind.OutsideQuantileBand,
  schema: BUILTIN_SELECTOR_OPERATION_SCHEMAS.OutsideQuantileBand,
  inputFields: operation => [operation.field],
});

/** `outside-quantile-band` 选择器内置实现：按分位上下界或外扩围栏筛出越界数值行 */
const outsideQuantileBandSelectorImplementation = defineRowSelectorImplementation({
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
      if (isFiniteNumber(value) && (value < lower || value > upper)) {
        selected.push({ row, rank: selected.length + 1 });
      }
    }

    return selected;
  },
});

/** 内置行选择器语义定义列表，与自定义选择器共用同一注册与分派流程 */
export const BUILTIN_ROW_SELECTORS: ReadonlyArray<AnyRowSelectorDefinition> = [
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
export const BUILTIN_ROW_SELECTOR_IMPLEMENTATIONS: ReadonlyArray<AnySynchronousRowSelectorImplementation> = [
  minSelectorImplementation,
  maxSelectorImplementation,
  firstSelectorImplementation,
  lastSelectorImplementation,
  topSelectorImplementation,
  bottomSelectorImplementation,
  nthSelectorImplementation,
  outsideQuantileBandSelectorImplementation,
];
