import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import type { DataView } from '../../src';
import {
  applyDataTransformsToDataView,
  createDataView,
  defineDataTransform,
  defineDataTransformImplementation,
  FieldMeasurementType,
  resolveDataTransformRegistry,
} from '../../src';

const sourceView = (): DataView =>
  createDataView(
    [{ source: 2, stale: 'old' }],
    [
      { name: 'source', type: FieldMeasurementType.Continuous },
      { name: 'stale', type: FieldMeasurementType.Categorical },
    ],
  );

describe('DataView 变换模型演进', () => {
  it('按 preserve 输出模型保留既有字段并继承派生字段类型', () => {
    const copyField = defineDataTransform({
      kind: 'copy-field',
      paramsSchema: strictObject({ field: NonBlankStringSchema, as: NonBlankStringSchema }),
      inputFields: operation => [operation.params.field],
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: operation.params.as, type: { from: operation.params.field } }],
      }),
    });
    const copyFieldImplementation = defineDataTransformImplementation({
      definition: copyField,
      apply: (rows, operation) => rows.map(row => ({ ...row, [operation.params.as]: row[operation.params.field] })),
    });

    const result = applyDataTransformsToDataView(
      sourceView(),
      [{ kind: 'copy-field', params: { field: 'source', as: 'copy' } }],
      {
        registries: { transforms: resolveDataTransformRegistry([copyField]) },
        dataTransformImplementations: [copyFieldImplementation],
      },
    ).dataView;

    expect(result.rows).toEqual([{ source: 2, stale: 'old', copy: 2 }]);
    expect(result.model).toEqual([
      { name: 'source', type: FieldMeasurementType.Continuous },
      { name: 'stale', type: FieldMeasurementType.Categorical },
      { name: 'copy', type: FieldMeasurementType.Continuous },
    ]);
  });

  it('按 replace 输出模型丢弃陈旧字段，并为未定类型派生字段观察规范标量类型', () => {
    const replaceRows = defineDataTransform({
      kind: 'replace-rows',
      paramsSchema: strictObject({ as: NonBlankStringSchema }),
      outputModel: operation => ({
        kind: 'replace',
        fields: [{ field: operation.params.as, type: FieldMeasurementType.Continuous }],
      }),
    });
    const replaceRowsImpl = defineDataTransformImplementation({
      definition: replaceRows,
      apply: (_rows, operation) => [{ [operation.params.as]: 7 }],
    });

    const replaced = applyDataTransformsToDataView(sourceView(), [{ kind: 'replace-rows', params: { as: 'value' } }], {
      registries: { transforms: resolveDataTransformRegistry([replaceRows]) },
      dataTransformImplementations: [replaceRowsImpl],
    }).dataView;
    expect(replaced.rows).toEqual([{ value: 7 }]);
    expect(replaced.model).toEqual([{ name: 'value', type: FieldMeasurementType.Continuous }]);

    const untypedReplace = defineDataTransform({
      kind: 'untyped-replace',
      paramsSchema: strictObject({}),
      outputModel: () => ({ kind: 'replace', fields: [{ field: 'derived' }] }),
    });
    const untypedImpl = defineDataTransformImplementation({
      definition: untypedReplace,
      apply: () => [{ derived: 1 }],
    });

    const observed = applyDataTransformsToDataView(sourceView(), [{ kind: 'untyped-replace', params: {} }], {
      registries: { transforms: resolveDataTransformRegistry([untypedReplace]) },
      dataTransformImplementations: [untypedImpl],
    }).dataView;
    expect(observed.rows).toEqual([{ derived: 1 }]);
    expect(observed.model).toEqual([{ name: 'derived', type: 'continuous' }]);
  });

  it('在执行前拒绝引用不存在源字段的输出描述符', () => {
    let applyCalls = 0;
    const invalidOutput = defineDataTransform({
      kind: 'invalid-output',
      paramsSchema: strictObject({ as: NonBlankStringSchema }),
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: operation.params.as, type: { from: 'missing' } }],
      }),
    });
    const invalidOutputImpl = defineDataTransformImplementation({
      definition: invalidOutput,
      apply: (rows, operation) => {
        applyCalls += 1;
        return rows.map(row => ({ ...row, [operation.params.as]: 1 }));
      },
    });

    expect(() =>
      applyDataTransformsToDataView(sourceView(), [{ kind: 'invalid-output', params: { as: 'value' } }], {
        registries: { transforms: resolveDataTransformRegistry([invalidOutput]) },
        dataTransformImplementations: [invalidOutputImpl],
      }),
    ).toThrow('data: output references unknown field "missing"');
    expect(applyCalls).toBe(0);
  });

  it('在内置 stack / bin / summarize 管线中准确传播字段模型', () => {
    const salesView = createDataView(
      [
        { month: 'Jan', product: 'A', revenue: 3 },
        { month: 'Jan', product: 'B', revenue: 5 },
      ],
      [
        { name: 'month', type: FieldMeasurementType.Categorical },
        { name: 'product', type: FieldMeasurementType.Categorical },
        { name: 'revenue', type: FieldMeasurementType.Continuous },
      ],
    );

    const stacked = applyDataTransformsToDataView(salesView, [
      { kind: 'stack', params: { x: 'month', y: 'revenue', groupBy: 'product' } },
    ]).dataView;
    expect(stacked.model).toEqual([
      { name: 'month', type: FieldMeasurementType.Categorical },
      { name: 'product', type: FieldMeasurementType.Categorical },
      { name: 'revenue', type: FieldMeasurementType.Continuous },
      { name: 'y0', type: FieldMeasurementType.Continuous },
      { name: 'y1', type: FieldMeasurementType.Continuous },
    ]);

    const binned = applyDataTransformsToDataView(salesView, [{ kind: 'bin', params: { field: 'revenue' } }]).dataView;
    expect(binned.model).toEqual([
      { name: 'revenue', type: FieldMeasurementType.Continuous },
      { name: 'binStart', type: FieldMeasurementType.Continuous },
      { name: 'binEnd', type: FieldMeasurementType.Continuous },
      { name: 'binCount', type: FieldMeasurementType.Continuous },
    ]);

    const summarized = applyDataTransformsToDataView(salesView, [
      {
        kind: 'summarize',
        params: { groupBy: ['month'], metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }] },
      },
    ]).dataView;
    expect(summarized.rows).toEqual([{ month: 'Jan', totalRevenue: 8 }]);
    expect(summarized.model).toEqual([
      { name: 'month', type: FieldMeasurementType.Categorical },
      { name: 'totalRevenue', type: FieldMeasurementType.Continuous },
    ]);
  });
});
