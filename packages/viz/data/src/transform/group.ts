import type { Awaitable } from '@retikz/foundation';
import { DEFAULT_EPSILON, isFiniteNumber } from '@retikz/math';
import { scaleLinear as d3ScaleLinear } from 'd3-scale';

import { RetikzDataError } from '../error';
import { readFieldPath } from '../model';
import type { IRDataReducerOperation } from '../operators/reducer';
import { BuiltinReducerOperationKind, resolveReducerComputation } from '../operators/reducer';
import type { IRDataSelectorOperation, RowSelection } from '../operators/selector';
import { resolveSelectorComputation } from '../operators/selector';
import type { DataComputation, DataRecord } from '../shared';
import { computeDataValue, runDataComputation } from '../shared';
import type { DataTransformContext, DataTransformSemanticContext } from './contract';
import { groupRowsByFields } from './shared';
import { plannedReducerOutputs } from './statistic-plan';
import type {
  IRDataAnnotateSelector,
  IRDataAnnotateTransform,
  IRDataBinTransform,
  IRDataRelateTransform,
  IRDataSelectTransform,
  IRDataSummarizeTransform,
} from './types';

/** 分组变换共用的算子调度接口，解耦算法编排与底层同步/异步实现 */
export type GroupComputation = Readonly<{
  /** 对当前分组执行统计归约，允许同步或异步结果 */
  reduce: (rows: Array<DataRecord>, operation: IRDataReducerOperation) => Awaitable<DataRecord>;
  /** 对当前分组执行行选择，允许同步或异步结果 */
  select: (rows: Array<DataRecord>, operation: IRDataSelectorOperation) => Awaitable<Array<RowSelection>>;
}>;

/** `bin` 变换默认的区间下界输出字段名 */
const DEFAULT_BIN_START_FIELD = 'binStart';

/** `bin` 变换默认的区间上界输出字段名 */
const DEFAULT_BIN_END_FIELD = 'binEnd';

/** `bin` 未显式声明指标时的默认计数配置，同阶段内复用同一对象引用以命中解析缓存 */
const DEFAULT_BIN_COUNT_METRIC = { kind: BuiltinReducerOperationKind.Count, as: 'binCount' } as const;

/** `bin` 未指定分箱策略时的默认目标箱数 */
const DEFAULT_BIN_COUNT = 10;

/** 为单次同步分组变换构建带缓存的算子调度器，同一 `operation` 对象只解析一次 */
const synchronousGroupComputation = (context: DataTransformContext): GroupComputation => {
  const reducers = new Map<IRDataReducerOperation, ReturnType<typeof resolveReducerComputation>>();
  const selectors = new Map<IRDataSelectorOperation, ReturnType<typeof resolveSelectorComputation>>();
  return {
    reduce: (rows, operation) => {
      let reduce = reducers.get(operation);
      if (reduce === undefined) {
        reduce = resolveReducerComputation(operation, context);
        reducers.set(operation, reduce);
      }
      return reduce(rows);
    },
    select: (rows, operation) => {
      let select = selectors.get(operation);
      if (select === undefined) {
        select = resolveSelectorComputation(operation, context);
        selectors.set(operation, select);
      }
      return select(rows);
    },
  };
};

/** 统计归约动态输出字段的冲突校验约束 */
type ReducerOutputConstraints = {
  /** 不得被归约输出覆盖的既有字段集合 */
  reservedFields?: ReadonlySet<string>;
  /** 报错信息中用于描述既有字段来源的文案 */
  reservedLabel?: string;
};

/** 在执行归约前校验所有指标声明的输出字段，禁止与保留字段重名或彼此重复 */
export const assertReducerMetrics = (
  metrics: ReadonlyArray<IRDataReducerOperation>,
  context: Pick<DataTransformSemanticContext, 'dataReducerRegistry'>,
  constraints: ReducerOutputConstraints,
): void => {
  const seen = new Set<string>();

  for (const metric of metrics) {
    for (const { field } of plannedReducerOutputs(metric, context)) {
      if (constraints.reservedFields?.has(field) === true) {
        throw new RetikzDataError(
          `data: reducer output field "${field}" must not collide with ${constraints.reservedLabel ?? 'a reserved output field'}`,
        );
      }

      if (seen.has(field)) throw new RetikzDataError(`data: duplicate reducer output field "${field}"`);

      seen.add(field);
    }
  }
};

/** 对同一分组依次执行多个归约指标，并将各指标输出字段合并为一个记录片段 */
function* computeReducerMetrics(
  rows: Array<DataRecord>,
  metrics: ReadonlyArray<IRDataReducerOperation>,
  context: DataTransformContext,
  computation: GroupComputation = synchronousGroupComputation(context),
): DataComputation<DataRecord> {
  const out: DataRecord = {};

  for (const metric of metrics) Object.assign(out, yield* computeDataValue(() => computation.reduce(rows, metric)));

  return out;
}

/** 读取标注选择器对应的回填值字段；`first`、`last`、`nth` 等无 `by` 字段的选择器返回 `undefined`（改为回填排名） */
const selectorValueFieldOf = (selector: IRDataAnnotateSelector['selector']): string | undefined => {
  if (!('by' in selector)) return undefined;
  const field = selector.by;
  return typeof field === 'string' ? field : undefined;
};

/** 执行 `annotate` 的全部单行选择器，产出待广播到组内每一行的字段片段 */
function* computeSelectorAnnotations(
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<DataRecord> {
  const out: DataRecord = {};

  for (const annotation of operation.params.selectors ?? []) {
    const selections = yield* computeDataValue(() => computation.select(rows, annotation.selector));
    if (selections.length === 0) continue;

    const selection = selections[0];
    const field = selectorValueFieldOf(annotation.selector);
    out[annotation.as] = field === undefined ? selection.rank : readFieldPath(selection.row, field);
  }

  return out;
}

/** 同步与异步共用的 `summarize` 生成器：按 `groupBy` 分组并执行归约指标，每组输出一行 */
export function* computeSummarize(
  rows: Array<DataRecord>,
  operation: IRDataSummarizeTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];
  let validated = false;

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    if (!validated) {
      assertReducerMetrics(operation.params.metrics, context, {
        reservedFields: new Set(operation.params.groupBy ?? []),
        reservedLabel: 'a groupBy field',
      });
      validated = true;
    }
    output.push(
      context.groupProvenance(
        {
          ...group.values,
          ...(yield* computeReducerMetrics(group.rows, operation.params.metrics, context, computation)),
        },
        group.rows,
      ),
    );
  }

  return output;
}

/** 同步执行分组归约，为每组生成聚合结果行 */
export const applySummarize = (
  rows: Array<DataRecord>,
  operation: IRDataSummarizeTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeSummarize(rows, operation, context, synchronousGroupComputation(context)));

/** 同步与异步共用的 `select` 生成器：按 `groupBy` 分组并输出选择器命中的原始行 */
export function* computeSelect(
  rows: Array<DataRecord>,
  operation: IRDataSelectTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const selections = yield* computeDataValue(() => computation.select(group.rows, operation.params.selector));
    output.push(
      ...selections.map(selection => ({
        ...selection.row,
        ...(operation.params.rankAs !== undefined && selection.rank !== undefined
          ? { [operation.params.rankAs]: selection.rank }
          : {}),
      })),
    );
  }

  return output;
}

/** 同步执行分组行选择，复制所选行并按需写入排名字段 */
export const applySelect = (
  rows: Array<DataRecord>,
  operation: IRDataSelectTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeSelect(rows, operation, context, synchronousGroupComputation(context)));

/** 同步与异步共用的 `annotate` 生成器：按 `groupBy` 分组，把指标与代表行结果回填到组内每一行 */
export function* computeAnnotate(
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];
  let validated = false;

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    if (!validated) {
      assertReducerMetrics(operation.params.metrics ?? [], context, {
        reservedFields: new Set((operation.params.selectors ?? []).map(selector => selector.as)),
        reservedLabel: 'an annotate selector output field',
      });
      validated = true;
    }
    const metricFields =
      operation.params.metrics === undefined
        ? {}
        : yield* computeReducerMetrics(group.rows, operation.params.metrics, context, computation);
    const selectorFields =
      operation.params.selectors === undefined
        ? {}
        : yield* computeSelectorAnnotations(group.rows, operation, context, computation);
    output.push(...group.rows.map(row => ({ ...row, ...metricFields, ...selectorFields })));
  }

  return output;
}

/** 同步计算分组统计与选择结果，并回填到组内每行的副本 */
export const applyAnnotate = (
  rows: Array<DataRecord>,
  operation: IRDataAnnotateTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeAnnotate(rows, operation, context, synchronousGroupComputation(context)));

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

/**
 * 同步与异步共用的 `bin` 生成器：按组对连续字段分箱，每箱输出一行（含空箱）
 * @description 分箱采用左闭右开区间 `[edge_i, edge_{i+1})`，最后一箱包含右端点；未传 `metrics` 时默认输出 `binCount`
 */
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

/** 将字段后缀首字母大写，用于拼接 `sourceX` / `targetX` 形式的端点输出字段名 */
const capitalize = (value: string): string => `${value.charAt(0).toUpperCase()}${value.slice(1)}`;

/** 拼接 `relate` 变换的端点输出字段名（如 `('source', 'x')` 生成 `'sourceX'`） */
export const relationEndpointOutputField = (prefix: 'source' | 'target', suffix: string): string =>
  `${prefix}${capitalize(suffix)}`;

/** 按端点映射表从选中的源行或目标行提取字段，并加上 `source` / `target` 前缀 */
const endpointFieldsOf = (
  prefix: 'source' | 'target',
  projection: IRDataRelateTransform['params']['source'],
  row: DataRecord,
): DataRecord => {
  const out: DataRecord = {};

  for (const [suffix, sourceField] of Object.entries(projection.fields)) {
    out[relationEndpointOutputField(prefix, suffix)] = readFieldPath(row, sourceField);
  }

  return out;
};

/** 计算源行与目标行之间的配对差值，并按需生成带前缀的差值文本标签 */
const pairMeasureFieldsOf = (operation: IRDataRelateTransform, source: DataRecord, target: DataRecord): DataRecord => {
  const out: DataRecord = {};

  for (const measure of operation.params.measures ?? []) {
    const sourceValue = Number(readFieldPath(source, measure.field));
    const targetValue = Number(readFieldPath(target, measure.field));
    const delta = targetValue - sourceValue;
    out[measure.as] = delta;
    if (measure.labelAs !== undefined) {
      const prefix = measure.labelPrefix !== undefined && delta >= 0 ? measure.labelPrefix : '';
      out[measure.labelAs] = `${prefix}${delta}`;
    }
  }

  return out;
};

/** 同步与异步共用的 `relate` 生成器：按组选出源行与目标行，映射端点字段并派生配对差值 */
export function* computeRelate(
  rows: Array<DataRecord>,
  operation: IRDataRelateTransform,
  context: DataTransformContext,
  computation: GroupComputation,
): DataComputation<Array<DataRecord>> {
  const output: Array<DataRecord> = [];

  for (const group of groupRowsByFields(rows, operation.params.groupBy)) {
    const sources = yield* computeDataValue(() => computation.select(group.rows, operation.params.source.selector));
    const targets = yield* computeDataValue(() => computation.select(group.rows, operation.params.target.selector));
    if (sources.length === 0 || targets.length === 0) continue;

    const source = sources[0].row;
    const target = targets[0].row;
    output.push(
      context.groupProvenance(
        {
          ...group.values,
          ...endpointFieldsOf('source', operation.params.source, source),
          ...endpointFieldsOf('target', operation.params.target, target),
          ...pairMeasureFieldsOf(operation, source, target),
        },
        [source, target],
      ),
    );
  }

  return output;
}

/** 同步选取每组的首个源、目标结果，生成带端点字段、差值及来源的关系行 */
export const applyRelate = (
  rows: Array<DataRecord>,
  operation: IRDataRelateTransform,
  context: DataTransformContext,
): Array<DataRecord> =>
  runDataComputation(computeRelate(rows, operation, context, synchronousGroupComputation(context)));
