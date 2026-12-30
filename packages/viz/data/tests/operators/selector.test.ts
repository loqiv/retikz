import { describe, expect, it } from 'vitest';
import { literal, strictObject, string } from 'zod';

import type { IRDataSelectorOperation } from '../../src';
import {
  BuiltinSelectorOperationKind,
  DataSelectorTiePolicy,
  DataSortOrder,
  defineDataSelector,
  defineDataSelectorImplementation,
  resolveDataSelectorImplementationRegistry,
  resolveDataSelectorRegistry,
  RetikzDataError,
  SelectorOperationSchema,
} from '../../src';
import { DEFAULT_DATA_TRANSFORM_CONTEXT } from '../../src/execution';
import { resolveSelectorComputation, resolveSelectorOperator } from '../../src/operators/selector';

describe('行选择算子', () => {
  it('按 first / last / all 并列策略选择数值最小与最大行', () => {
    const rows = [
      { id: 'first-min', value: 1 },
      { id: 'last-min', value: 1 },
      { id: 'middle', value: 2 },
      { id: 'max', value: 3 },
      { id: 'invalid', value: Number.NaN },
    ];
    const selectIds = (operation: IRDataSelectorOperation) =>
      resolveSelectorComputation(operation, DEFAULT_DATA_TRANSFORM_CONTEXT)(rows).map(selection => selection.row.id);

    expect(selectIds({ kind: BuiltinSelectorOperationKind.Min, by: 'value' })).toEqual(['first-min']);
    expect(selectIds({ kind: BuiltinSelectorOperationKind.Min, by: 'value', tie: DataSelectorTiePolicy.Last })).toEqual(
      ['last-min'],
    );
    expect(selectIds({ kind: BuiltinSelectorOperationKind.Min, by: 'value', tie: DataSelectorTiePolicy.All })).toEqual([
      'first-min',
      'last-min',
    ]);
    expect(selectIds({ kind: BuiltinSelectorOperationKind.Max, by: 'value' })).toEqual(['max']);
  });

  it('支持 first / last 无 orderBy 快路径，以及带 orderBy 的稳定一基排名与 nth', () => {
    const rows = [
      { id: 'b', order: 2 },
      { id: 'a-1', order: 1 },
      { id: 'a-2', order: 1 },
    ];
    const orderBy = [{ field: 'order', order: DataSortOrder.Ascending }];

    expect(
      resolveSelectorComputation({ kind: BuiltinSelectorOperationKind.First }, DEFAULT_DATA_TRANSFORM_CONTEXT)(rows),
    ).toEqual([{ row: rows[0], rank: 1 }]);
    expect(
      resolveSelectorComputation({ kind: BuiltinSelectorOperationKind.Last }, DEFAULT_DATA_TRANSFORM_CONTEXT)(rows),
    ).toEqual([{ row: rows[2], rank: 1 }]);

    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.First, orderBy },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual([{ row: rows[1], rank: 1 }]);
    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Last, orderBy },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual([{ row: rows[0], rank: 1 }]);
    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Nth, orderBy, index: 1 },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual([{ row: rows[2], rank: 2 }]);
    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Nth, orderBy, index: 3 },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows),
    ).toEqual([]);
  });

  it('按边界并列策略扩展 top 与 bottom 选择', () => {
    const rows = [
      { id: 'high', value: 3 },
      { id: 'tie-first', value: 2 },
      { id: 'tie-last', value: 2 },
      { id: 'low', value: 1 },
    ];

    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Top, by: 'value', n: 2, tie: DataSelectorTiePolicy.All },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows).map(selection => selection.row.id),
    ).toEqual(['high', 'tie-first', 'tie-last']);
    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Bottom, by: 'value', n: 2, tie: DataSelectorTiePolicy.Last },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )(rows).map(selection => selection.row.id),
    ).toEqual(['low', 'tie-last']);
  });

  it('选择分位带与外扩围栏之外的行', () => {
    const rows = [{ value: 0 }, { value: 1 }, { value: 2 }, { value: 3 }, { value: 100 }];
    const selectValues = (operation: IRDataSelectorOperation) =>
      resolveSelectorComputation(operation, DEFAULT_DATA_TRANSFORM_CONTEXT)(rows).map(selection => selection.row.value);
    const base = {
      kind: BuiltinSelectorOperationKind.OutsideQuantileBand,
      field: 'value',
      lowerP: 0.25,
      upperP: 0.75,
    } as const;

    expect(selectValues(base)).toEqual([0, 100]);
    expect(selectValues({ ...base, boundary: { kind: 'spread', factor: 1.5 } })).toEqual([100]);
  });

  it('对空输入或全非有限数值输入返回空选择', () => {
    const operations: Array<IRDataSelectorOperation> = [
      { kind: BuiltinSelectorOperationKind.Min, by: 'value' },
      { kind: BuiltinSelectorOperationKind.Max, by: 'value' },
      { kind: BuiltinSelectorOperationKind.First },
      { kind: BuiltinSelectorOperationKind.Last },
      { kind: BuiltinSelectorOperationKind.Top, by: 'value', n: 1 },
      { kind: BuiltinSelectorOperationKind.Bottom, by: 'value', n: 1 },
      { kind: BuiltinSelectorOperationKind.Nth, orderBy: [{ field: 'value' }], index: 0 },
      { kind: BuiltinSelectorOperationKind.OutsideQuantileBand, field: 'value', lowerP: 0.25, upperP: 0.75 },
    ];

    for (const operation of operations) {
      expect(resolveSelectorComputation(operation, DEFAULT_DATA_TRANSFORM_CONTEXT)([])).toEqual([]);
    }
    expect(
      resolveSelectorComputation(
        { kind: BuiltinSelectorOperationKind.Min, by: 'value' },
        DEFAULT_DATA_TRANSFORM_CONTEXT,
      )([{ value: Number.NaN }, { value: Infinity }]),
    ).toEqual([]);
  });

  it('报告输入字段、透传自定义 schema 转换并校验注册表一致性', () => {
    const nthOperator = resolveSelectorOperator({
      kind: BuiltinSelectorOperationKind.Nth,
      orderBy: [{ field: 'group' }, { field: 'value', order: DataSortOrder.Descending }],
      index: 0,
    });
    expect(nthOperator.definition.inputFields?.(nthOperator.operation as never) ?? []).toEqual(['group', 'value']);

    const invalid = { kind: BuiltinSelectorOperationKind.Min, by: 'value', typo: true } as const;
    expect(SelectorOperationSchema.safeParse(invalid).success).toBe(false);
    expect(() => resolveSelectorComputation(invalid, DEFAULT_DATA_TRANSFORM_CONTEXT)([{ value: 2 }])).toThrow();

    let observed: unknown;
    const definition = defineDataSelector({
      kind: 'custom-stamped-selector',
      schema: strictObject({
        kind: literal('custom-stamped-selector'),
        stamp: string().transform(value => new Date(value)),
      }),
    });
    const otherDefinition = defineDataSelector({
      kind: 'custom-stamped-selector',
      schema: strictObject({ kind: literal('custom-stamped-selector'), stamp: string() }),
    });
    const implementation = defineDataSelectorImplementation({
      definition,
      select: (_rows, operation) => {
        observed = operation.stamp;
        return [];
      },
    });
    const registry = resolveDataSelectorRegistry([definition]);
    const context = {
      ...DEFAULT_DATA_TRANSFORM_CONTEXT,
      registries: {
        selectors: registry,
        selectorImplementations: resolveDataSelectorImplementationRegistry(registry, [implementation]),
      },
    };

    expect(
      resolveSelectorComputation({ kind: 'custom-stamped-selector', stamp: '2026-07-11T00:00:00.000Z' }, context)([]),
    ).toEqual([]);
    expect(observed).toEqual(new Date('2026-07-11T00:00:00.000Z'));

    expect(() => resolveDataSelectorRegistry([definition, definition])).toThrow(
      'data: duplicate row selector registration: "custom-stamped-selector"',
    );
    expect(() => resolveSelectorOperator({ kind: 'unknown-selector' })).toThrow(
      'data: selector kind "unknown-selector" is not registered',
    );
    expect(() => resolveDataSelectorImplementationRegistry(registry, [implementation, implementation])).toThrow(
      /duplicate implementation/,
    );
    expect(() =>
      resolveDataSelectorImplementationRegistry(registry, [
        defineDataSelectorImplementation({ definition: otherDefinition, select: () => [] }),
      ]),
    ).toThrow(RetikzDataError);
  });
});
