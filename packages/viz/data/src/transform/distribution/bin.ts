import { DEFAULT_EPSILON } from '@retikz/math';
import { scaleLinear as d3ScaleLinear } from 'd3-scale';

import type { DataRecord } from '../../_shared';
import { RetikzDataError } from '../../error';
import { prepareFieldReader } from '../../model';
import { BuiltinReducerOperationKind, resolveReducerComputation } from '../../operators/reducer';
import type { DataTransformContext } from '../contract';
import { groupRowsByFields } from '../shared';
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

/** 按 `count`、`step` 或 `thresholds`（三者互斥）计算当前分组的分箱边界数组及等宽步长（非等宽为 `undefined`） */
const binEdges = (
  operation: IRDataBinTransform,
  rows: ReadonlyArray<DataRecord>,
  readField: (row: DataRecord) => unknown,
): { edges: Array<number>; uniformWidth?: number } => {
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
      const value = readField(row);
      if (typeof value === 'number' && Number.isFinite(value)) {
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
    return { edges: [domainMin, ...interior, domainMax] };
  }

  const { step, count = DEFAULT_BIN_COUNT, nice = true } = operation.params;
  let [lo, hi] = [domainMin, domainMax];
  if (step === undefined && operation.params.extent === undefined) {
    if (nice) {
      const niceDomain = d3ScaleLinear().domain([lo, hi]).nice(count).domain();
      lo = niceDomain[0];
      hi = niceDomain[1];
    }
    if (hi === lo) hi = lo + 1;
  }

  // 跨度溢出时在半尺度上计算边界，按边界二分，避免落箱时再次求差溢出。
  const scale = Number.isFinite(hi - lo) ? 1 : 2;
  const span = hi / scale - lo / scale;
  const width = step === undefined ? span / count : step / scale;
  const binCount = step === undefined ? count : Math.max(1, Math.ceil(span / width - DEFAULT_EPSILON));
  const edges = Array.from({ length: binCount + 1 }, (_, i) => (lo / scale + i * width) * scale);
  if (span > 0) edges[binCount] = hi;

  return scale === 1 ? { edges, uniformWidth: width } : { edges };
};

/** ⚡同步按指定策略分箱并计算每箱统计指标：预编译字段 reader，等宽 `count`/`step` 策略走 O(1) 算术落箱并校验浮点边界 */
export const applyBin = (
  rows: Array<DataRecord>,
  operation: IRDataBinTransform,
  context: DataTransformContext,
): Array<DataRecord> => {
  if (rows.length === 0) return [];

  const { startField, endField } = binOutputFields(operation);
  const reducers = binMetricOperations(operation).map(metric => resolveReducerComputation(metric, context));
  const readField = prepareFieldReader(operation.params.field);
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const { edges, uniformWidth } = binEdges(operation, group.rows, readField);
    const binCount = edges.length - 1;
    const buckets: Array<Array<DataRecord>> = Array.from({ length: binCount }, () => []);
    const firstEdge = edges[0];
    const lastEdge = edges[binCount];
    const invWidth = uniformWidth !== undefined && uniformWidth > 0 ? 1 / uniformWidth : undefined;
    for (const row of group.rows) {
      const value = readField(row);
      if (typeof value !== 'number' || !Number.isFinite(value) || value < firstEdge || value > lastEdge) continue;

      let low: number;
      if (invWidth !== undefined && Number.isFinite(invWidth)) {
        // 等宽分箱直接 O(1) 算术定位，并用相邻边界微调消除浮点舍入偏差
        low = Math.floor((value - firstEdge) * invWidth);
        if (low < 0) low = 0;
        else if (low >= binCount) low = binCount - 1;
        while (low > 0 && value < edges[low]) low--;
        while (low < binCount - 1 && value >= edges[low + 1]) low++;
      } else {
        low = 0;
        let high = binCount - 1;
        while (low < high) {
          const mid = (low + high + 1) >> 1;
          if (value >= edges[mid]) low = mid;
          else high = mid - 1;
        }
      }
      if (value >= edges[low] && (value < edges[low + 1] || (low === binCount - 1 && value <= edges[low + 1]))) {
        buckets[low].push(row);
      }
    }

    for (let i = 0; i < binCount; i++) {
      const members = buckets[i];
      const start = edges[i];
      const end = edges[i + 1];
      const sum = start + end;
      const out: DataRecord = {
        ...group.values,
        [startField]: start,
        [endField]: end,
        [operation.params.field]: Number.isFinite(sum) ? sum / 2 : start / 2 + end / 2,
      };
      for (const reduce of reducers) Object.assign(out, reduce(members));
      output.push(context.groupProvenance(out, members));
    }
  }

  return output;
};
