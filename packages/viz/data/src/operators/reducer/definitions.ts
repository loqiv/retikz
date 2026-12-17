import { FieldMeasurementType } from '../../model';
import type { DataRecord } from '../../shared';
import {
  calculateFiniteExtent,
  finiteFieldValuesOf,
  calculateMean,
  calculateMedian,
  calculateQuantileBandStats,
  calculateQuantile,
  calculateSortedQuantile,
  spreadFactorOf,
  valuesWithin,
} from '../statistics';
import type { AnyStatisticsReducerDefinition, AnySynchronousStatisticsReducerImplementation } from './contract';
import { defineStatisticsReducer, defineStatisticsReducerImplementation } from './contract';
import { BUILTIN_REDUCER_OPERATION_SCHEMAS, BuiltinReducerOperationKind } from './schema';

/** `count` 归约语义定义：统计组内行数，不读取源字段 */
const countReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Count,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Count,
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `count` 归约内置实现：直接输出当前分组的总行数 */
const countReducerImplementation = defineStatisticsReducerImplementation({
  definition: countReducerDefinition,
  reduce: (rows, operation) => ({ [operation.as]: rows.length }),
});

/** `sum` 归约语义定义：读取单个数值字段并输出有限值之和 */
const sumReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Sum,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Sum,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `sum` 归约内置实现：累加字段内的全部有限数值（空组返回 `0`） */
const sumReducerImplementation = defineStatisticsReducerImplementation({
  definition: sumReducerDefinition,
  reduce: (rows, operation) => ({
    [operation.as]: finiteFieldValuesOf(rows, operation.field).reduce((sum, value) => sum + value, 0),
  }),
});

/** `mean` 归约语义定义：读取单个数值字段并输出有限值平均数 */
const meanReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Mean,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Mean,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `mean` 归约内置实现：对字段内的有限数值求算术平均 */
const meanReducerImplementation = defineStatisticsReducerImplementation({
  definition: meanReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateMean(values) };
  },
});

/** `median` 归约语义定义：读取单个数值字段并输出有限值中位数 */
const medianReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Median,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Median,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `median` 归约内置实现：对字段内的有限数值求中位数 */
const medianReducerImplementation = defineStatisticsReducerImplementation({
  definition: medianReducerDefinition,
  reduce: (rows, operation) => ({ [operation.as]: calculateMedian(finiteFieldValuesOf(rows, operation.field)) }),
});

/** `min` 归约语义定义：读取单个数值字段并输出有限值最小值 */
const minReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Min,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Min,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `min` 归约内置实现：取字段内有限数值的最小值 */
const minReducerImplementation = defineStatisticsReducerImplementation({
  definition: minReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateFiniteExtent(values).min };
  },
});

/** `max` 归约语义定义：读取单个数值字段并输出有限值最大值 */
const maxReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Max,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Max,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `max` 归约内置实现：取字段内有限数值的最大值 */
const maxReducerImplementation = defineStatisticsReducerImplementation({
  definition: maxReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateFiniteExtent(values).max };
  },
});

/** `extent` 归约语义定义：读取单个数值字段并同时输出最小值与最大值两个字段 */
const extentReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Extent,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Extent,
  inputFields: operation => [operation.field],
  outputs: operation => [
    { field: operation.as.min, type: FieldMeasurementType.Continuous },
    { field: operation.as.max, type: FieldMeasurementType.Continuous },
  ],
});

/** `extent` 归约内置实现：单遍扫描输出有限数值的最小值与最大值 */
const extentReducerImplementation = defineStatisticsReducerImplementation({
  definition: extentReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    const { min, max } = calculateFiniteExtent(values);
    return { [operation.as.min]: min, [operation.as.max]: max };
  },
});

/** `quantile` 归约语义定义：读取单个数值字段并输出指定概率位置的分位点 */
const quantileReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.Quantile,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Quantile,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `quantile` 归约内置实现：按线性插值计算目标分位点 */
const quantileReducerImplementation = defineStatisticsReducerImplementation({
  definition: quantileReducerDefinition,
  reduce: (rows, operation) => ({
    [operation.as]: calculateQuantile(finiteFieldValuesOf(rows, operation.field), operation.p),
  }),
});

/** `quantile-band` 归约语义定义：计算分位上下界、附加分位点以及可选围栏与须线字段 */
const quantileBandReducerDefinition = defineStatisticsReducer({
  kind: BuiltinReducerOperationKind.QuantileBand,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.QuantileBand,
  inputFields: operation => [operation.field],
  outputs: operation => {
    const fields: Array<string> = [
      operation.outputs.lower,
      operation.outputs.upper,
      ...(operation.outputs.points?.map(point => point.as) ?? []),
    ];

    for (const key of [
      'spread',
      'lowerFence',
      'upperFence',
      'whiskerMin',
      'whiskerMax',
      'min',
      'max',
      'count',
    ] as const) {
      const field = operation.outputs[key];
      if (field !== undefined) fields.push(field);
    }

    return fields.map(field => ({ field, type: FieldMeasurementType.Continuous }));
  },
});

/** `quantile-band` 归约内置实现：按一次排序结果同时产出分位区间、极值与须线端点 */
const quantileBandReducerImplementation = defineStatisticsReducerImplementation({
  definition: quantileBandReducerDefinition,
  reduce: (rows, operation) => {
    const stats = calculateQuantileBandStats(rows, operation.field, operation.lowerP, operation.upperP);
    const out: DataRecord = {
      [operation.outputs.lower]: stats.lower,
      [operation.outputs.upper]: stats.upper,
    };

    for (const point of operation.outputs.points ?? [])
      out[point.as] = calculateSortedQuantile(stats.sortedValues, point.p);
    if (operation.outputs.spread !== undefined) out[operation.outputs.spread] = stats.spread;
    if (operation.outputs.min !== undefined) out[operation.outputs.min] = stats.min;
    if (operation.outputs.max !== undefined) out[operation.outputs.max] = stats.max;
    if (operation.outputs.count !== undefined) out[operation.outputs.count] = stats.count;

    if (operation.whisker?.kind === 'minMax') {
      if (operation.outputs.whiskerMin !== undefined) out[operation.outputs.whiskerMin] = stats.min;
      if (operation.outputs.whiskerMax !== undefined) out[operation.outputs.whiskerMax] = stats.max;
    }

    if (operation.whisker?.kind === 'spread') {
      const factor = spreadFactorOf(operation.whisker.factor);
      const lowerFence = stats.lower - factor * stats.spread;
      const upperFence = stats.upper + factor * stats.spread;
      if (operation.outputs.lowerFence !== undefined) out[operation.outputs.lowerFence] = lowerFence;
      if (operation.outputs.upperFence !== undefined) out[operation.outputs.upperFence] = upperFence;
      if (operation.outputs.whiskerMin !== undefined || operation.outputs.whiskerMax !== undefined) {
        const insideFence = valuesWithin(stats.sortedValues, lowerFence, upperFence);
        const whiskerExtent = calculateFiniteExtent(insideFence);
        if (operation.outputs.whiskerMin !== undefined) out[operation.outputs.whiskerMin] = whiskerExtent.min;
        if (operation.outputs.whiskerMax !== undefined) out[operation.outputs.whiskerMax] = whiskerExtent.max;
      }
    }

    return out;
  },
});

/** 内置统计归约语义定义列表，与自定义定义共用同一注册与分派流程 */
export const BUILTIN_STATISTICS_REDUCERS: ReadonlyArray<AnyStatisticsReducerDefinition> = [
  countReducerDefinition,
  sumReducerDefinition,
  meanReducerDefinition,
  medianReducerDefinition,
  minReducerDefinition,
  maxReducerDefinition,
  extentReducerDefinition,
  quantileReducerDefinition,
  quantileBandReducerDefinition,
];

/** 内置统计归约同步计算实现列表 */
export const BUILTIN_STATISTICS_REDUCER_IMPLEMENTATIONS: ReadonlyArray<AnySynchronousStatisticsReducerImplementation> =
  [
    countReducerImplementation,
    sumReducerImplementation,
    meanReducerImplementation,
    medianReducerImplementation,
    minReducerImplementation,
    maxReducerImplementation,
    extentReducerImplementation,
    quantileReducerImplementation,
    quantileBandReducerImplementation,
  ];
