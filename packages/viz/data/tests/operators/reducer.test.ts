import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import type { DataRecord, IRDataReducerOperation } from '../../src';
import {
  BuiltinReducerOperationKind,
  defineDataReducer,
  defineDataReducerImplementation,
  FieldMeasurementType,
  ReducerOperationSchema,
  resolveDataReducerImplementationRegistry,
  resolveDataReducerRegistry,
  RetikzDataError,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';
import { finiteFieldValuesOf } from '../../src/operators';
import { resolveReducerComputation, resolveReducerOperator } from '../../src/operators/reducer';

describe('统计归约算子', () => {
  it('仅提取有限的数字字段值', () => {
    const rows: Array<DataRecord> = [
      { value: 0 },
      { value: Number.NaN },
      { value: 2 },
      { value: Number.POSITIVE_INFINITY },
      { value: '3' },
    ];

    expect(finiteFieldValuesOf(rows, 'value')).toEqual([0, 2]);
  });

  it('根据有限字段值计算标量归约器与范围端点', () => {
    const rows = [{ value: 1 }, { value: 4 }, { value: 9 }, { value: Number.NaN }, { value: Infinity }, {}];

    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Count, as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 6 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Sum, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 14 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Mean, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 14 / 3 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Median, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 4 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Min, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 1 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Max, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 9 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Extent, field: 'value', as: { min: 'low', max: 'high' } },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ low: 1, high: 9 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Quantile, field: 'value', p: 0.25, as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 2.5 });
  });

  it('使有限均值和中位数在数值极限附近保持稳定', () => {
    const reduce = (
      values: Array<number>,
      kind: typeof BuiltinReducerOperationKind.Mean | typeof BuiltinReducerOperationKind.Median,
    ) =>
      resolveReducerComputation(
        { kind, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(values.map(value => ({ value }))).result;

    expect(reduce([1e308, 1e308], BuiltinReducerOperationKind.Mean)).toBe(1e308);
    expect(reduce([1e308, -1e308], BuiltinReducerOperationKind.Mean)).toBe(0);
    expect(reduce([1e308, 1e308], BuiltinReducerOperationKind.Median)).toBe(1e308);
    expect(reduce([-1e308, 1e308], BuiltinReducerOperationKind.Median)).toBe(0);
  });

  it('计算大样本极值而不将值展开为函数调用参数', () => {
    const rows = Array.from({ length: 1_000_000 }, (_, index) => ({ value: index + 1 }));

    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Min, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 1 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Max, field: 'value', as: 'result' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ result: 1_000_000 });
    expect(
      resolveReducerComputation(
        { kind: BuiltinReducerOperationKind.Extent, field: 'value', as: { min: 'low', max: 'high' } },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ low: 1, high: 1_000_000 });
    expect(
      resolveReducerComputation(
        {
          kind: BuiltinReducerOperationKind.QuantileBand,
          field: 'value',
          lowerP: 0.25,
          upperP: 0.75,
          outputs: { lower: 'lower', upper: 'upper', min: 'min', max: 'max' },
        },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toMatchObject({ min: 1, max: 1_000_000 });
  });

  it('对空输入保留 count/sum 为 0，并将未定义统计量输出为 NaN', () => {
    const identityOperations: Array<IRDataReducerOperation> = [
      { kind: BuiltinReducerOperationKind.Count, as: 'result' },
      { kind: BuiltinReducerOperationKind.Sum, field: 'value', as: 'result' },
    ];
    const undefinedScalarOperations: Array<IRDataReducerOperation> = [
      { kind: BuiltinReducerOperationKind.Mean, field: 'value', as: 'result' },
      { kind: BuiltinReducerOperationKind.Median, field: 'value', as: 'result' },
      { kind: BuiltinReducerOperationKind.Min, field: 'value', as: 'result' },
      { kind: BuiltinReducerOperationKind.Max, field: 'value', as: 'result' },
      { kind: BuiltinReducerOperationKind.Quantile, field: 'value', p: 0.5, as: 'result' },
    ];

    for (const operation of identityOperations) {
      expect(resolveReducerComputation(operation, DEFAULT_DATA_TRANSFORM_CONTEXT)([])).toEqual({ result: 0 });
    }
    for (const operation of undefinedScalarOperations) {
      expect(Number.isNaN(resolveReducerComputation(operation, DEFAULT_DATA_TRANSFORM_CONTEXT)([]).result)).toBe(true);
    }

    const extent = resolveReducerComputation(
      { kind: BuiltinReducerOperationKind.Extent, field: 'value', as: { min: 'low', max: 'high' } },
      DEFAULT_DATA_TRANSFORM_CONTEXT,
    )([]);
    expect(Number.isNaN(extent.low)).toBe(true);
    expect(Number.isNaN(extent.high)).toBe(true);

    const band = resolveReducerComputation(
      {
        kind: BuiltinReducerOperationKind.QuantileBand,
        field: 'value',
        lowerP: 0.25,
        upperP: 0.75,
        outputs: {
          lower: 'lower',
          upper: 'upper',
          points: [{ p: 0.5, as: 'median' }],
          spread: 'spread',
          lowerFence: 'lowerFence',
          upperFence: 'upperFence',
          whiskerMin: 'whiskerMin',
          whiskerMax: 'whiskerMax',
          min: 'min',
          max: 'max',
          count: 'count',
        },
        whisker: { kind: 'spread' },
      },
      DEFAULT_DATA_TRANSFORM_CONTEXT,
    )([]);

    expect(band.count).toBe(0);
    for (const [field, value] of Object.entries(band)) {
      if (field === 'count') continue;
      expect(Number.isNaN(value)).toBe(true);
    }
  });

  it('计算分位带点、围栏、须线与极值元数据', () => {
    const rows = [{ value: 0 }, { value: 1 }, { value: 2 }, { value: 3 }, { value: 100 }];

    expect(
      resolveReducerComputation(
        {
          kind: BuiltinReducerOperationKind.QuantileBand,
          field: 'value',
          lowerP: 0.25,
          upperP: 0.75,
          outputs: {
            lower: 'lower',
            upper: 'upper',
            points: [{ p: 0.5, as: 'median' }],
            spread: 'spread',
            lowerFence: 'lowerFence',
            upperFence: 'upperFence',
            whiskerMin: 'whiskerMin',
            whiskerMax: 'whiskerMax',
            min: 'min',
            max: 'max',
            count: 'count',
          },
          whisker: { kind: 'spread', factor: 1.5 },
        },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({
      lower: 1,
      upper: 3,
      median: 2,
      spread: 2,
      lowerFence: -2,
      upperFence: 6,
      whiskerMin: 0,
      whiskerMax: 3,
      min: 0,
      max: 100,
      count: 5,
    });

    expect(
      resolveReducerComputation(
        {
          kind: BuiltinReducerOperationKind.QuantileBand,
          field: 'value',
          lowerP: 0.25,
          upperP: 0.75,
          outputs: { lower: 'lower', upper: 'upper', whiskerMin: 'whiskerMin', whiskerMax: 'whiskerMax' },
          whisker: { kind: 'minMax' },
        },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual({ lower: 1, upper: 3, whiskerMin: 0, whiskerMax: 100 });
  });

  it('通过注册表契约报告输入输出描述符，并在 schema 与直接调度边界一致拒绝未知字段', () => {
    const outputsOf = (
      operation: Parameters<typeof resolveReducerOperator>[0],
      registry?: ReturnType<typeof resolveDataReducerRegistry>,
    ) => {
      const resolved = resolveReducerOperator(operation, registry);
      return resolved.definition.outputs(resolved.operation as never);
    };

    expect(outputsOf({ kind: 'count', as: 'rows' })).toEqual([
      { field: 'rows', type: FieldMeasurementType.Continuous },
    ]);
    expect(outputsOf({ kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } })).toEqual([
      { field: 'low', type: FieldMeasurementType.Continuous },
      { field: 'high', type: FieldMeasurementType.Continuous },
    ]);

    const bandOperator = resolveReducerOperator({
      kind: BuiltinReducerOperationKind.QuantileBand,
      field: 'value',
      lowerP: 0.25,
      upperP: 0.75,
      outputs: { lower: 'q1', upper: 'q3', points: [{ p: 0.5, as: 'median' }], count: 'count' },
    });
    expect(bandOperator.definition.inputFields?.(bandOperator.operation as never) ?? []).toEqual(['value']);
    expect(bandOperator.definition.outputs(bandOperator.operation as never).map(item => item.field)).toEqual([
      'q1',
      'q3',
      'median',
      'count',
    ]);

    const invalid = { kind: BuiltinReducerOperationKind.Sum, field: 'value', as: 'total', typo: true } as const;
    expect(ReducerOperationSchema.safeParse(invalid).success).toBe(false);
    expect(() => resolveReducerComputation(invalid, DEFAULT_DATA_TRANSFORM_CONTEXT)([{ value: 2 }])).toThrow();
  });

  it('支持自定义归约器 schema 转换透传并校验语义与实现注册表一致性', () => {
    let observed: unknown;
    const definition = defineDataReducer({
      kind: 'custom-stamped',
      schema: strictObject({
        kind: literal('custom-stamped'),
        stamp: string().transform(value => new Date(value)),
      }),
      outputs: () => [{ field: 'metric', type: FieldMeasurementType.Continuous }],
    });
    const otherDefinition = defineDataReducer({
      kind: 'custom-stamped',
      schema: strictObject({ kind: literal('custom-stamped'), stamp: string() }),
      outputs: () => [],
    });
    const implementation = defineDataReducerImplementation({
      definition,
      reduce: (_rows, operation) => {
        observed = operation.stamp;
        return {};
      },
    });
    const registry = resolveDataReducerRegistry([definition]);
    const context = {
      ...DEFAULT_DATA_TRANSFORM_CONTEXT,
      registries: {
        reducers: registry,
        reducerImplementations: resolveDataReducerImplementationRegistry(registry, [implementation]),
      },
    };

    expect(
      resolveReducerComputation({ kind: 'custom-stamped', stamp: '2026-07-11T00:00:00.000Z' }, context)([]),
    ).toEqual({});
    expect(observed).toEqual(new Date('2026-07-11T00:00:00.000Z'));

    expect(() => resolveDataReducerRegistry([definition, definition])).toThrow(
      'data: duplicate statistics reducer registration: "custom-stamped"',
    );
    expect(() => resolveReducerOperator({ kind: 'unknown-reducer' })).toThrow(
      'data: reducer kind "unknown-reducer" is not registered',
    );
    expect(() => resolveDataReducerImplementationRegistry(registry, [implementation, implementation])).toThrow(
      /duplicate implementation/,
    );
    expect(() =>
      resolveDataReducerImplementationRegistry(registry, [
        defineDataReducerImplementation({ definition: otherDefinition, reduce: () => ({}) }),
      ]),
    ).toThrow(RetikzDataError);
  });
});
