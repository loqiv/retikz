import type { DataRecord } from '../../_shared';
import { FieldMeasurementType } from '../../model';
import { prepareFieldReader } from '../../model';
import {
  calculateExtentWithin,
  calculateFiniteExtent,
  calculateMean,
  calculateQuantileBandStats,
  calculateQuantileInPlace,
  finiteFieldValuesOf,
  quickselectInPlace,
  spreadFactorOf,
} from '../statistics';
import type { AnyDataReducerDefinition, AnyDataReducerImplementation } from './contract';
import { defineDataReducer, defineDataReducerImplementation } from './contract';
import { BUILTIN_REDUCER_OPERATION_SCHEMAS, BuiltinReducerOperationKind } from './schema';

/** `count` 归约语义定义：统计组内行数，不读取源字段 */
const countReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Count,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Count,
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `count` 归约内置实现：直接输出当前分组的总行数 */
const countReducerImplementation = defineDataReducerImplementation({
  definition: countReducerDefinition,
  reduce: (rows, operation) => ({ [operation.as]: rows.length }),
});

/** `sum` 归约语义定义：读取单个数值字段并输出有限值之和 */
const sumReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Sum,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Sum,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** ⚡`sum` 归约内置实现：单遍直接累加有限数值，免分配中间数组（空组返回 `0`） */
const sumReducerImplementation = defineDataReducerImplementation({
  definition: sumReducerDefinition,
  reduce: (rows, operation) => {
    const read = prepareFieldReader(operation.field);
    let sum = 0;
    for (const row of rows) {
      const value = read(row);
      if (typeof value === 'number' && Number.isFinite(value)) sum += value;
    }
    return { [operation.as]: sum };
  },
});

/** `mean` 归约语义定义：读取单个数值字段并输出有限值平均数 */
const meanReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Mean,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Mean,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `mean` 归约内置实现：对字段内的有限数值求算术平均 */
const meanReducerImplementation = defineDataReducerImplementation({
  definition: meanReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateMean(values) };
  },
});

/** `median` 归约语义定义：读取单个数值字段并输出有限值中位数 */
const medianReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Median,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Median,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** ⚡`median` 归约内置实现：直接在刚提取的有限数值数组上原地 Quickselect，免额外拷贝与排序 */
const medianReducerImplementation = defineDataReducerImplementation({
  definition: medianReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    const length = values.length;
    if (length === 0) return { [operation.as]: NaN };
    if (length === 1) return { [operation.as]: values[0] };
    const middle = Math.floor(length / 2);
    const upper = quickselectInPlace(values, middle, 0, length - 1);
    if (length % 2 === 1) return { [operation.as]: upper };
    let lower = values[0];
    for (let i = 1; i < middle; i++) {
      if (values[i] > lower) lower = values[i];
    }
    return {
      [operation.as]: Math.sign(lower) === Math.sign(upper) ? lower + (upper - lower) / 2 : lower / 2 + upper / 2,
    };
  },
});

/** `min` 归约语义定义：读取单个数值字段并输出有限值最小值 */
const minReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Min,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Min,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `min` 归约内置实现：取字段内有限数值的最小值 */
const minReducerImplementation = defineDataReducerImplementation({
  definition: minReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateFiniteExtent(values).min };
  },
});

/** `max` 归约语义定义：读取单个数值字段并输出有限值最大值 */
const maxReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Max,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Max,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** `max` 归约内置实现：取字段内有限数值的最大值 */
const maxReducerImplementation = defineDataReducerImplementation({
  definition: maxReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    return { [operation.as]: calculateFiniteExtent(values).max };
  },
});

/** `extent` 归约语义定义：读取单个数值字段并同时输出最小值与最大值两个字段 */
const extentReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Extent,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Extent,
  inputFields: operation => [operation.field],
  outputs: operation => [
    { field: operation.as.min, type: FieldMeasurementType.Continuous },
    { field: operation.as.max, type: FieldMeasurementType.Continuous },
  ],
});

/** `extent` 归约内置实现：单遍扫描输出有限数值的最小值与最大值 */
const extentReducerImplementation = defineDataReducerImplementation({
  definition: extentReducerDefinition,
  reduce: (rows, operation) => {
    const values = finiteFieldValuesOf(rows, operation.field);
    const { min, max } = calculateFiniteExtent(values);
    return { [operation.as.min]: min, [operation.as.max]: max };
  },
});

/** `quantile` 归约语义定义：读取单个数值字段并输出指定概率位置的分位点 */
const quantileReducerDefinition = defineDataReducer({
  kind: BuiltinReducerOperationKind.Quantile,
  schema: BUILTIN_REDUCER_OPERATION_SCHEMAS.Quantile,
  inputFields: operation => [operation.field],
  outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
});

/** ⚡`quantile` 归约内置实现：直接在有限数值数组上原地 Quickselect 插值，免拷贝与全排序 */
const quantileReducerImplementation = defineDataReducerImplementation({
  definition: quantileReducerDefinition,
  reduce: (rows, operation) => ({
    [operation.as]: calculateQuantileInPlace(finiteFieldValuesOf(rows, operation.field), operation.p),
  }),
});

/** `quantile-band` 归约语义定义：计算分位上下界、附加分位点以及可选围栏与须线字段 */
const quantileBandReducerDefinition = defineDataReducer({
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

/** ⚡`quantile-band` 归约内置实现：批量 Quickselect 一次性产出分位区间、附加分位点、极值与须线端点 */
const quantileBandReducerImplementation = defineDataReducerImplementation({
  definition: quantileBandReducerDefinition,
  reduce: (rows, operation) => {
    const extraPoints = operation.outputs.points ?? [];
    const stats = calculateQuantileBandStats(
      rows,
      operation.field,
      operation.lowerP,
      operation.upperP,
      extraPoints.map(point => point.p),
    );
    const out: DataRecord = {
      [operation.outputs.lower]: stats.lower,
      [operation.outputs.upper]: stats.upper,
    };

    for (let i = 0; i < extraPoints.length; i++) out[extraPoints[i].as] = stats.extraValues[i];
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
        const whiskerExtent = calculateExtentWithin(stats.values, lowerFence, upperFence);
        if (operation.outputs.whiskerMin !== undefined) out[operation.outputs.whiskerMin] = whiskerExtent.min;
        if (operation.outputs.whiskerMax !== undefined) out[operation.outputs.whiskerMax] = whiskerExtent.max;
      }
    }

    return out;
  },
});

/** 内置统计归约语义定义列表，与自定义定义共用同一注册与分派流程 */
export const BUILTIN_DATA_REDUCERS: ReadonlyArray<AnyDataReducerDefinition> = [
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
export const BUILTIN_DATA_REDUCER_IMPLEMENTATIONS: ReadonlyArray<AnyDataReducerImplementation> = [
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
