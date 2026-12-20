import type { DataRecord } from '../../_shared';
import { RetikzDataError } from '../../error';
import { inferCategoryDomain, prepareFieldReader } from '../../model';
import type {
  IRDataDeriveIntervalTransform,
  IRDataJitterTransform,
  IRDataNormalizeTransform,
  IRDataStackTransform,
} from './schema';
import { JitterAxis, NormalizeBasis, StackOffset } from './schema';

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

/** ⚡`stack` 变换实现：预编译字段 reader 并内联有限数判定，免循环内路径解析与跨模块 getter 开销 */
export const applyStack = (rows: Array<DataRecord>, operation: IRDataStackTransform): Array<DataRecord> => {
  const startField = operation.params.startField ?? DEFAULT_START_FIELD;
  const endField = operation.params.endField ?? DEFAULT_END_FIELD;
  const offset: StackOffset = operation.params.offset ?? StackOffset.Zero;
  const readY = prepareFieldReader(operation.params.y);

  if (offset === StackOffset.Overlap) {
    return rows.map(row => {
      const value = readY(row);
      return { ...row, [startField]: 0, [endField]: typeof value === 'number' && Number.isFinite(value) ? value : 0 };
    });
  }

  const groupByField = operation.params.groupBy;
  let ranks: Array<number> | undefined;
  if (groupByField !== undefined) {
    const readGroup = prepareFieldReader(groupByField);
    const seriesValues = rows.map(readGroup);
    const seriesOrder = inferCategoryDomain(seriesValues);
    const seriesRank = new Map(seriesOrder.map((series, index) => [series, index] as const));
    ranks = seriesValues.map(series =>
      typeof series === 'string' || typeof series === 'number'
        ? (seriesRank.get(series) ?? seriesOrder.length)
        : seriesOrder.length,
    );
  }

  const readX = operation.params.x === undefined ? undefined : prepareFieldReader(operation.params.x);
  const groups = new Map<unknown, Array<number>>();
  const SINGLE_CHAIN_KEY = Symbol('single-chain');

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const key = readX === undefined ? SINGLE_CHAIN_KEY : readX(rows[rowIndex]);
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
      const value = readY(rows[index]);
      return typeof value === 'number' && Number.isFinite(value) ? value : 0;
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

/** `normalize` 变换实现：将每行数值除以所在分组总和得到组内占比，保持行数不变。省略 `groupBy` 时全表为一组；遇到有限负值报错，缺失或非有限值按 `0` 计入，组总和为 `0` 时输出 `0` */
export const applyNormalize = (rows: Array<DataRecord>, operation: IRDataNormalizeTransform): Array<DataRecord> => {
  const outField = operation.params.as ?? operation.params.field;
  const scale = operation.params.basis === NormalizeBasis.Percent ? 100 : 1;
  const groupBy = operation.params.groupBy;
  const segments = new Array<number>(rows.length);

  if (groupBy === undefined) {
    const readField = prepareFieldReader(operation.params.field);
    let sum = 0;
    for (let index = 0; index < rows.length; index++) {
      const value = readField(rows[index]);
      const finite = typeof value === 'number' && Number.isFinite(value);
      if (finite && value < 0) {
        throw new RetikzDataError(
          `data: normalize transform does not support negative values in field "${operation.params.field}"; handle signed data before normalization`,
        );
      }
      const segment = finite ? value : 0;
      segments[index] = segment;
      sum += segment;
    }
    return rows.map((row, index) => ({
      ...row,
      [outField]: sum === 0 ? 0 : (segments[index] / sum) * scale,
    }));
  }

  type GroupSumTrie = { children: Map<unknown, GroupSumTrie>; sum: number };
  const root: GroupSumTrie = { children: new Map(), sum: 0 };
  const leaves = new Array<GroupSumTrie>(rows.length);
  const groupReaders = groupBy.map(prepareFieldReader);
  const readValue = prepareFieldReader(operation.params.field);

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const value = readValue(row);
    const finite = typeof value === 'number' && Number.isFinite(value);
    if (finite && value < 0) {
      throw new RetikzDataError(
        `data: normalize transform does not support negative values in field "${operation.params.field}"; handle signed data before normalization`,
      );
    }

    const segment = finite ? value : 0;
    let node = root;
    for (const readGroup of groupReaders) {
      const key = readGroup(row) ?? null;
      let next = node.children.get(key);
      if (next === undefined) {
        next = { children: new Map(), sum: 0 };
        node.children.set(key, next);
      }
      node = next;
    }

    segments[index] = segment;
    leaves[index] = node;
    node.sum += segment;
  }

  return rows.map((row, index) => {
    const sum = leaves[index].sum;
    const share = sum === 0 ? 0 : (segments[index] / sum) * scale;

    return { ...row, [outField]: share };
  });
};

/** `derive-interval` 变换实现：逐行派生 `[startField, endField]` 区间，保持行数不变。同时提供 `startFrom` 和 `endFrom` 时优先按双端点读取，否则生成 `[baseline, from]` */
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

  const finiteOr = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;

  if (twoField) {
    const readStart = prepareFieldReader(operation.params.startFrom as string);
    const readEnd = prepareFieldReader(operation.params.endFrom as string);
    return rows.map(row => ({
      ...row,
      [startField]: finiteOr(readStart(row), baseline),
      [endField]: finiteOr(readEnd(row), baseline),
    }));
  }

  const readFrom = prepareFieldReader(operation.params.from as string);
  return rows.map(row => ({
    ...row,
    [startField]: baseline,
    [endField]: finiteOr(readFrom(row), baseline),
  }));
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

/** `jitter` 变换实现：在原始数据空间中为连续数值字段添加确定性伪随机偏移，保持行数不变。非有限值保留原值但仍消耗一次随机数以保证后续行偏移确定性 */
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
  const readX = jitterX ? prepareFieldReader(xField) : undefined;
  const readY = jitterY ? prepareFieldReader(yField) : undefined;

  const perturb = (row: DataRecord, read: (r: DataRecord) => unknown): unknown => {
    const delta = offset();
    const value = read(row);
    return typeof value === 'number' && Number.isFinite(value) ? value + delta : value;
  };

  return rows.map(row => {
    const next: DataRecord = { ...row };
    if (readX !== undefined) next[xField] = perturb(row, readX);
    if (readY !== undefined) next[yField] = perturb(row, readY);

    return next;
  });
};
