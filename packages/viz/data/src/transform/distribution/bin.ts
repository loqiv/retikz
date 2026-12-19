import { DEFAULT_EPSILON, isFiniteNumber } from '@retikz/math';
import { scaleLinear as d3ScaleLinear } from 'd3-scale';

import type { DataComputation, DataRecord } from '../../_shared';
import { computeDataValue, runDataComputation } from '../../_shared';
import { RetikzDataError } from '../../error';
import { readFieldPath } from '../../model';
import type { IRDataReducerOperation } from '../../operators/reducer';
import { BuiltinReducerOperationKind } from '../../operators/reducer';
import type { DataTransformContext } from '../contract';
import type { GroupComputation } from '../shared';
import { groupRowsByFields, synchronousGroupComputation } from '../shared';
import type { IRDataBinTransform } from './schema';

/** `bin` 变换默认的区间下界输出字段名 */
const DEFAULT_BIN_START_FIELD = 'binStart';

/** `bin` 变换默认的区间上界输出字段名 */
const DEFAULT_BIN_END_FIELD = 'binEnd';

/** `bin` 未显式声明指标时的默认计数配置，同阶段内复用同一对象引用以命中解析缓存 */
const DEFAULT_BIN_COUNT_METRIC = { kind: BuiltinReducerOperationKind.Count, as: 'binCount' } as const;

/** `bin` 未指定分箱策略时的默认目标箱数 */
const DEFAULT_BIN_COUNT = 10;

/** 解析 `bin` 变换的区间上下界输出字段名（缺省回落为 `binStart` / `binEnd`） */
export const binOutputFields = (operation: IRDataBinTransform): { startField: string; endField: string } => ({
  startField: operation.params.startField ?? DEFAULT_BIN_START_FIELD,
  endField: operation.params.endField ?? DEFAULT_BIN_END_FIELD,
});

/** 解析 `bin` 变换使用的箱内指标列表，省略时默认统计每箱行数（`binCount`） */
export const binMetricOperations = (
  operation: IRDataBinTransform,
): NonNullable<IRDataBinTransform['params']['metrics']> => operation.params.metrics ?? [DEFAULT_BIN_COUNT_METRIC];

/** 按 `count`、`step` 或 `thresholds`（三者互斥）计算当前分组的分箱边界数组 */
const binEdges = (operation: IRDataBinTransform, rows: ReadonlyArray<DataRecord>): Array<number> => {
  const strategies =
    (operation.params.count !== undefined ? 1 : 0) +
    (operation.params.step !== undefined ? 1 : 0) +
    (operation.params.thresholds !== undefined ? 1 : 0);
  if (strategies > 1) {
    throw new RetikzDataError(
      'data: bin transform strategies count / step / thresholds are mutually exclusive; set at most one',
    );
  }

  let domainMin: number;
  let domainMax: number;
  if (operation.params.extent !== undefined) {
    [domainMin, domainMax] = operation.params.extent;
  } else {
    let observedMin = Infinity;
    let observedMax = -Infinity;
    for (const row of rows) {
      const value = readFieldPath(row, operation.params.field);
      if (isFiniteNumber(value)) {
        if (value < observedMin) observedMin = value;
        if (value > observedMax) observedMax = value;
      }
    }
    domainMin = observedMin === Infinity ? 0 : observedMin;
    domainMax = observedMax === -Infinity ? 0 : observedMax;
  }

  if (operation.params.thresholds !== undefined) {
    const interior = [...operation.params.thresholds]
      .sort((a, b) => a - b)
      .filter(threshold => threshold > domainMin && threshold < domainMax);
    return [domainMin, ...interior, domainMax];
  }

  if (operation.params.step !== undefined) {
    const step = operation.params.step;
    const span = domainMax - domainMin;
    const binCount = Math.max(1, Math.ceil(span / step - DEFAULT_EPSILON));
    const edges = Array.from({ length: binCount + 1 }, (_, i) => domainMin + i * step);
    if (span > 0) edges[binCount] = domainMax;

    return edges;
  }

  const count = operation.params.count ?? DEFAULT_BIN_COUNT;
  const nice = operation.params.nice ?? true;
  let [lo, hi] = [domainMin, domainMax];
  if (nice && operation.params.extent === undefined) {
    [lo, hi] = d3ScaleLinear().domain([domainMin, domainMax]).nice(count).domain() as [number, number];
  }

  if (hi - lo < 1e-12) hi = lo + 1;
  const width = (hi - lo) / count;
  const edges = Array.from({ length: count + 1 }, (_, i) => lo + i * width);
  edges[count] = hi;

  return edges;
};

/** 对单个分箱内的成员行依次执行归约指标并合并输出字段 */
function* computeBinMetrics(
  rows: Array<DataRecord>,
  metrics: ReadonlyArray<IRDataReducerOperation>,
  computation: GroupComputation,
): DataComputation<DataRecord> {
  const out: DataRecord = {};

  for (const metric of metrics) Object.assign(out, yield* computeDataValue(() => computation.reduce(rows, metric)));

  return out;
}

/** 同步与异步共用的 `bin` 生成器：按组对连续字段分箱，每箱输出一行（含空箱）。区间采用左闭右开 `[edge_i, edge_{i+1})` 且最后一箱含右端点；未传 `metrics` 时默认输出 `binCount` */
export function* computeBin(
  rows: Array<DataRecord>,
  operation: IRDataBinTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  if (rows.length === 0) return [];

  const { startField, endField } = binOutputFields(operation);
  const metrics = binMetricOperations(operation);
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const edges = binEdges(operation, group.rows);
    const binCount = edges.length - 1;
    const buckets: Array<Array<DataRecord>> = Array.from({ length: binCount }, () => []);
    const firstEdge = edges[0];
    const lastEdge = edges[binCount];

    for (const row of group.rows) {
      const value = readFieldPath(row, operation.params.field);
      if (!isFiniteNumber(value) || value < firstEdge || value > lastEdge) continue;

      let low = 0;
      let high = binCount - 1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (value >= edges[mid]) low = mid;
        else high = mid - 1;
      }
      if (value >= edges[low] && (value < edges[low + 1] || (low === binCount - 1 && value <= edges[low + 1]))) {
        buckets[low].push(row);
      }
    }

    for (const [i, members] of buckets.entries()) {
      const start = edges[i];
      const end = edges[i + 1];
      const out: DataRecord = {
        ...group.values,
        [startField]: start,
        [endField]: end,
        [operation.params.field]: (start + end) / 2,
        ...(yield* computeBinMetrics(members, metrics, computation)),
      };
      output.push(context.groupProvenance(out, members));
    }
  }

  return output;
}

/** 同步按指定策略分箱并计算每个箱的统计指标 */
export const applyBin = (
  rows: Array<DataRecord>,
  operation: IRDataBinTransform,
  context: DataTransformContext,
): Array<DataRecord> => runDataComputation(computeBin(rows, operation, context, synchronousGroupComputation(context)));
