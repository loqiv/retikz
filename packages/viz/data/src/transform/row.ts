import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../error';
import { inferCategoryDomain, readFieldPath } from '../model';
import { sortRowsByField } from '../order';
import type { DataRecord } from '../shared';
import { JitterAxis, NormalizeBasis, StackOffset } from './constants';
import { groupRowsByFields } from './shared';
import type {
  IRDataDeriveIntervalTransform,
  IRDataJitterTransform,
  IRDataNormalizeTransform,
  IRDataSortTransform,
  IRDataStackTransform,
} from './types';

/** `sort` 变换实现：按分组字段逐层分组，每组内按目标字段稳定排序，等值行保持原输入顺序 */
export const applySort = (rows: Array<DataRecord>, operation: IRDataSortTransform): Array<DataRecord> =>
  groupRowsByFields(rows, operation.params.groupBy).flatMap(group =>
    sortRowsByField(group.rows, operation.params.field, operation.params.order),
  );

/** `stack` 变换默认下界输出字段名 */
export const DEFAULT_START_FIELD = 'y0';

/** `stack` 变换默认上界输出字段名 */
export const DEFAULT_END_FIELD = 'y1';

/** `derive-interval` 变换默认起点输出字段名 */
export const DEFAULT_DERIVE_START_FIELD = 'y0';

/** `derive-interval` 变换默认终点输出字段名 */
export const DEFAULT_DERIVE_END_FIELD = 'y1';

/** `jitter` 变换默认被扰动的 `x` 字段名 */
export const DEFAULT_JITTER_X_FIELD = 'x';

/** `jitter` 变换默认被扰动的 `y` 字段名 */
export const DEFAULT_JITTER_Y_FIELD = 'y';

/**
 * `stack` 变换实现：在每个 `x` 分组内按系列顺序累加 `y`，为每行派生起止区间 `[startField, endField]`
 * @description 系列顺序取 `groupBy` 值的全局首次出现顺序；缺失或非有限值按 `0` 计入；`normalize` 偏移模式遇到有限负值时报错
 */
export const applyStack = (rows: Array<DataRecord>, operation: IRDataStackTransform): Array<DataRecord> => {
  const startField = operation.params.startField ?? DEFAULT_START_FIELD;
  const endField = operation.params.endField ?? DEFAULT_END_FIELD;
  const offset: StackOffset = operation.params.offset ?? StackOffset.Zero;

  if (offset === StackOffset.Overlap) {
    return rows.map(row => {
      const value = readFieldPath(row, operation.params.y);
      return { ...row, [startField]: 0, [endField]: isFiniteNumber(value) ? value : 0 };
    });
  }

  const groupByField = operation.params.groupBy;
  let ranks: Array<number> | undefined;
  if (groupByField !== undefined) {
    const seriesValues = rows.map(row => readFieldPath(row, groupByField));
    const seriesOrder = inferCategoryDomain(seriesValues);
    const seriesRank = new Map(seriesOrder.map((series, index) => [series, index] as const));
    ranks = seriesValues.map(series =>
      typeof series === 'string' || typeof series === 'number'
        ? (seriesRank.get(series) ?? seriesOrder.length)
        : seriesOrder.length,
    );
  }

  const groups = new Map<unknown, Array<number>>();
  const SINGLE_CHAIN_KEY = Symbol('single-chain');

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const key = operation.params.x === undefined ? SINGLE_CHAIN_KEY : readFieldPath(row, operation.params.x);
    const bucket = groups.get(key);
    if (bucket) bucket.push(rowIndex);
    else groups.set(key, [rowIndex]);
  }

  const output = new Array<DataRecord>(rows.length);
  for (const positions of groups.values()) {
    if (ranks !== undefined && positions.length > 1) {
      const rankTable = ranks;
      positions.sort((a, b) => rankTable[a] - rankTable[b]);
    }
    const values = positions.map(index => {
      const value = readFieldPath(rows[index], operation.params.y);
      return isFiniteNumber(value) ? value : 0;
    });
    const writeBounds = (position: number, start: number, end: number): void => {
      output[position] = { ...rows[position], [startField]: start, [endField]: end };
    };

    if (offset === StackOffset.Normalize && values.some(value => value < 0)) {
      throw new RetikzDataError(
        `data: stack transform offset "normalize" does not support negative values in field "${operation.params.y}"; use offset "diverging" for signed data`,
      );
    }

    if (offset === StackOffset.Diverging) {
      let positive = 0;
      let negative = 0;
      positions.forEach((position, index) => {
        const segment = values[index] ?? 0;
        if (segment >= 0) {
          writeBounds(position, positive, positive + segment);
          positive += segment;
        } else {
          writeBounds(position, negative + segment, negative);
          negative += segment;
        }
      });

      continue;
    }

    const total =
      offset === StackOffset.Normalize || offset === StackOffset.Center
        ? values.reduce((sum, value) => sum + value, 0)
        : 0;
    const scale = offset === StackOffset.Normalize ? (total === 0 ? 0 : 1 / total) : 1;
    let cumulative = offset === StackOffset.Center ? (-total * scale) / 2 : 0;
    positions.forEach((position, index) => {
      const segment = (values[index] ?? 0) * scale;
      const y0 = cumulative;
      const y1 = cumulative + segment;
      cumulative = y1;
      writeBounds(position, y0, y1);
    });
  }

  return output;
};

/**
 * `normalize` 变换实现：将每行数值除以所在分组总和得到组内占比，保持行数不变
 * @description 省略 `groupBy` 时以全表为一组；遇到有限负值直接报错，缺失或非有限值按 `0` 计入；组总和为 `0` 时输出 `0`
 */
export const applyNormalize = (rows: Array<DataRecord>, operation: IRDataNormalizeTransform): Array<DataRecord> => {
  const outField = operation.params.as ?? operation.params.field;
  const scale = operation.params.basis === NormalizeBasis.Percent ? 100 : 1;
  const groupBy = operation.params.groupBy;
  const segments = new Array<number>(rows.length);

  if (groupBy === undefined) {
    let sum = 0;
    for (let index = 0; index < rows.length; index++) {
      const value = readFieldPath(rows[index], operation.params.field);
      if (isFiniteNumber(value) && value < 0) {
        throw new RetikzDataError(
          `data: normalize transform does not support negative values in field "${operation.params.field}"; handle signed data before normalization`,
        );
      }
      const segment = isFiniteNumber(value) ? value : 0;
      segments[index] = segment;
      sum += segment;
    }
    return rows.map((row, index) => ({
      ...row,
      [outField]: sum === 0 ? 0 : (segments[index] / sum) * scale,
    }));
  }

  const sums = new Map<string, number>();
  const keys = new Array<string>(rows.length);

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const value = readFieldPath(row, operation.params.field);
    if (isFiniteNumber(value) && value < 0) {
      throw new RetikzDataError(
        `data: normalize transform does not support negative values in field "${operation.params.field}"; handle signed data before normalization`,
      );
    }

    const segment = isFiniteNumber(value) ? value : 0;
    const key = JSON.stringify(groupBy.map(field => readFieldPath(row, field) ?? null));
    segments[index] = segment;
    keys[index] = key;
    sums.set(key, (sums.get(key) ?? 0) + segment);
  }

  return rows.map((row, index) => {
    const sum = sums.get(keys[index]) ?? 0;
    const share = sum === 0 ? 0 : (segments[index] / sum) * scale;

    return { ...row, [outField]: share };
  });
};

/**
 * `derive-interval` 变换实现：逐行派生 `[startField, endField]` 区间，保持行数不变
 * @description 同时提供 `startFrom` 和 `endFrom` 时优先按双端点模式读取；否则按单值模式生成 `[baseline, from]`
 */
export const applyDeriveInterval = (
  rows: Array<DataRecord>,
  operation: IRDataDeriveIntervalTransform,
): Array<DataRecord> => {
  const startField = operation.params.startField ?? DEFAULT_DERIVE_START_FIELD;
  const endField = operation.params.endField ?? DEFAULT_DERIVE_END_FIELD;
  const baseline = operation.params.baseline ?? 0;
  const twoField = operation.params.startFrom !== undefined && operation.params.endFrom !== undefined;
  if (!twoField && operation.params.from === undefined) {
    throw new RetikzDataError(
      'data: derive-interval transform requires either `from` (baseline->value) or both `startFrom` and `endFrom`',
    );
  }

  const finiteOr = (value: unknown, fallback: number): number => (isFiniteNumber(value) ? value : fallback);

  return rows.map(row => {
    if (twoField) {
      const start = finiteOr(readFieldPath(row, operation.params.startFrom as string), baseline);
      const end = finiteOr(readFieldPath(row, operation.params.endFrom as string), baseline);
      return { ...row, [startField]: start, [endField]: end };
    }

    const end = finiteOr(readFieldPath(row, operation.params.from as string), baseline);

    return { ...row, [startField]: baseline, [endField]: end };
  });
};

/** 确定性伪随机数生成器（Mulberry32）：相同 `seed` 产出一致的 `[0, 1)` 序列，保证服务端渲染与客户端结果一致 */
const mulberry32 = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * `jitter` 变换实现：在原始数据空间中为连续数值字段添加确定性伪随机偏移，保持行数不变
 * @description 非有限值会保留原值，但仍会消耗一次随机数以保证后续各行的偏移确定性
 */
export const applyJitter = (rows: Array<DataRecord>, operation: IRDataJitterTransform): Array<DataRecord> => {
  const axis = operation.params.axis ?? JitterAxis.X;
  const amount = operation.params.amount ?? 1;
  const seed = operation.params.seed ?? 0;
  const xField = operation.params.xField ?? DEFAULT_JITTER_X_FIELD;
  const yField = operation.params.yField ?? DEFAULT_JITTER_Y_FIELD;
  const jitterX = axis === JitterAxis.X || axis === JitterAxis.Both;
  const jitterY = axis === JitterAxis.Y || axis === JitterAxis.Both;
  const rng = mulberry32(seed);
  const offset = (): number => (rng() * 2 - 1) * amount;

  const perturb = (row: DataRecord, field: string): unknown => {
    const delta = offset();
    const value = readFieldPath(row, field);
    return isFiniteNumber(value) ? value + delta : value;
  };

  return rows.map(row => {
    const next: DataRecord = { ...row };
    if (jitterX) next[xField] = perturb(row, xField);
    if (jitterY) next[yField] = perturb(row, yField);

    return next;
  });
};
