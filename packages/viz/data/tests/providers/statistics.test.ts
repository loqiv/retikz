import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import {
  BuiltinReducerOperationKind,
  BuiltinSelectorOperationKind,
  FieldMeasurementType,
  defineDataSelector,
  defineDataSelectorImplementation,
  defineDataReducer,
  defineDataReducerImplementation,
  ReducerOperationSchema,
  resolveDataSelectorImplementationRegistry,
  resolveDataSelectorRegistry,
  resolveDataReducerImplementationRegistry,
  resolveDataReducerRegistry,
  SelectorOperationSchema,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';
import {
  BUILTIN_REDUCER_OPERATION_SCHEMAS,
  resolveReducerComputation,
  resolveReducerOperator,
} from '../../src/operators/reducer';
import { BUILTIN_SELECTOR_OPERATION_SCHEMAS, resolveSelectorComputation } from '../../src/operators/selector';

describe('统计提供者 schema 边界', () => {
  it('对每个内置定义使用 schema 所属模块实例', () => {
    const reducerRegistry = resolveDataReducerRegistry();
    const selectorRegistry = resolveDataSelectorRegistry();
    const reducerSchemas = [
      [BuiltinReducerOperationKind.Count, BUILTIN_REDUCER_OPERATION_SCHEMAS.Count],
      [BuiltinReducerOperationKind.Sum, BUILTIN_REDUCER_OPERATION_SCHEMAS.Sum],
      [BuiltinReducerOperationKind.Mean, BUILTIN_REDUCER_OPERATION_SCHEMAS.Mean],
      [BuiltinReducerOperationKind.Median, BUILTIN_REDUCER_OPERATION_SCHEMAS.Median],
      [BuiltinReducerOperationKind.Min, BUILTIN_REDUCER_OPERATION_SCHEMAS.Min],
      [BuiltinReducerOperationKind.Max, BUILTIN_REDUCER_OPERATION_SCHEMAS.Max],
      [BuiltinReducerOperationKind.Extent, BUILTIN_REDUCER_OPERATION_SCHEMAS.Extent],
      [BuiltinReducerOperationKind.Quantile, BUILTIN_REDUCER_OPERATION_SCHEMAS.Quantile],
      [BuiltinReducerOperationKind.QuantileBand, BUILTIN_REDUCER_OPERATION_SCHEMAS.QuantileBand],
    ] as const;
    const selectorSchemas = [
      [BuiltinSelectorOperationKind.Min, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Min],
      [BuiltinSelectorOperationKind.Max, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Max],
      [BuiltinSelectorOperationKind.First, BUILTIN_SELECTOR_OPERATION_SCHEMAS.First],
      [BuiltinSelectorOperationKind.Last, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Last],
      [BuiltinSelectorOperationKind.Top, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Top],
      [BuiltinSelectorOperationKind.Bottom, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Bottom],
      [BuiltinSelectorOperationKind.Nth, BUILTIN_SELECTOR_OPERATION_SCHEMAS.Nth],
      [BuiltinSelectorOperationKind.OutsideQuantileBand, BUILTIN_SELECTOR_OPERATION_SCHEMAS.OutsideQuantileBand],
    ] as const;

    for (const [kind, schema] of reducerSchemas) expect(reducerRegistry.get(kind)?.schema).toBe(schema);

    for (const [kind, schema] of selectorSchemas) expect(selectorRegistry.get(kind)?.schema).toBe(schema);
  });

  it('在 schema 和直接调度边界处一致拒绝额外的内置字段', () => {
    const reducer = { kind: BuiltinReducerOperationKind.Sum, field: 'value', as: 'total', typo: true } as const;
    const selector = { kind: BuiltinSelectorOperationKind.Min, by: 'value', typo: true } as const;

    expect(ReducerOperationSchema.safeParse(reducer).success).toBe(false);
    expect(() => resolveReducerComputation(reducer, DEFAULT_DATA_TRANSFORM_CONTEXT)([{ value: 2 }])).toThrow();
    expect(SelectorOperationSchema.safeParse(selector).success).toBe(false);
    expect(() => resolveSelectorComputation(selector, DEFAULT_DATA_TRANSFORM_CONTEXT)([{ value: 2 }])).toThrow();
  });

  it('公开标量缩减器和两个扩展端点的连续输出描述符', () => {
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
    expect(outputsOf({ kind: 'mean', field: 'value', as: 'average' })).toEqual([
      { field: 'average', type: FieldMeasurementType.Continuous },
    ]);
    expect(outputsOf({ kind: 'quantile', field: 'value', p: 0.5, as: 'median' })).toEqual([
      { field: 'median', type: FieldMeasurementType.Continuous },
    ]);
    expect(outputsOf({ kind: 'extent', field: 'value', as: { min: 'low', max: 'high' } })).toEqual([
      { field: 'low', type: FieldMeasurementType.Continuous },
      { field: 'high', type: FieldMeasurementType.Continuous },
    ]);
  });

  it('将注册的归约器描述符用于自定义标量候选', () => {
    const definition = defineDataReducer({
      kind: 'custom-scalar',
      schema: strictObject({ kind: literal('custom-scalar'), as: string() }),
      outputs: operation => [{ field: operation.as, type: FieldMeasurementType.Continuous }],
    });
    const registry = resolveDataReducerRegistry([definition]);
    const resolved = resolveReducerOperator({ kind: 'custom-scalar', as: 'metric' }, registry);

    expect(resolved.definition.outputs(resolved.operation as never)).toEqual([
      { field: 'metric', type: FieldMeasurementType.Continuous },
    ]);
  });

  it('将自定义归约器 schema 转换输出直接传递到其定义', () => {
    let observed: unknown;
    const definition = defineDataReducer({
      kind: 'unsafe-output',
      schema: strictObject({
        kind: literal('unsafe-output'),
        stamp: string().transform(value => new Date(value)),
      }),
      outputs: () => [],
    });
    const definitionImplementation = defineDataReducerImplementation({
      definition,
      reduce: (_rows, operation) => {
        observed = operation.stamp;
        return {};
      },
    });
    const context = {
      ...DEFAULT_DATA_TRANSFORM_CONTEXT,
      registries: {
        reducers: resolveDataReducerRegistry([definition]),
        reducerImplementations: resolveDataReducerImplementationRegistry(resolveDataReducerRegistry([definition]), [
          definitionImplementation,
        ]),
      },
    };
    const operation = { kind: 'unsafe-output', stamp: '2026-07-11T00:00:00.000Z' } as const;

    expect(resolveReducerComputation(operation, context)([])).toEqual({});
    expect(observed).toEqual(new Date('2026-07-11T00:00:00.000Z'));
  });

  it('将自定义选择器 schema 转换输出直接传递到其定义', () => {
    let observed: unknown;
    const definition = defineDataSelector({
      kind: 'unsafe-selector-output',
      schema: strictObject({
        kind: literal('unsafe-selector-output'),
        stamp: string().transform(value => new Date(value)),
      }),
    });
    const definitionImplementation = defineDataSelectorImplementation({
      definition,
      select: (_rows, operation) => {
        observed = operation.stamp;
        return [];
      },
    });
    const context = {
      ...DEFAULT_DATA_TRANSFORM_CONTEXT,
      registries: {
        selectors: resolveDataSelectorRegistry([definition]),
        selectorImplementations: resolveDataSelectorImplementationRegistry(resolveDataSelectorRegistry([definition]), [
          definitionImplementation,
        ]),
      },
    };
    const operation = { kind: 'unsafe-selector-output', stamp: '2026-07-11T00:00:00.000Z' } as const;

    expect(resolveSelectorComputation(operation, context)([])).toEqual([]);
    expect(observed).toEqual(new Date('2026-07-11T00:00:00.000Z'));
  });
});
