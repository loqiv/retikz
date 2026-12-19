import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { strictObject } from 'zod';

import type { DataView } from '../../src';
import {
  defineDataTransformImplementation,
  createDataView,
  applyDataTransformsToDataView,
  FieldMeasurementType,
  defineDataTransform,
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

describe('解决了数据视图转换', () => {
  it.each(['appearance', 'ascending'] as const)('当观察推断连续场时，拒绝 %s 类别顺序', order => {
    expect(() => createDataView([{ value: 1 }], [{ name: 'value', order }])).toThrow(/order.*categorical/);
  });

  it('当观察推断分类字段时保留顺序', () => {
    expect(createDataView([{ value: 'M' }], [{ name: 'value', order: ['S', 'M'] }]).model).toEqual([
      { name: 'value', type: 'categorical', order: ['S', 'M'] },
    ]);
  });

  it('保留输入字段证据并添加描述符导出的输出证据', () => {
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

  it('重建替换输出映射而不保留陈旧的输入证据', () => {
    const replaceRows = defineDataTransform({
      kind: 'replace-rows',
      paramsSchema: strictObject({ as: NonBlankStringSchema }),
      outputModel: operation => ({
        kind: 'replace',
        fields: [{ field: operation.params.as, type: FieldMeasurementType.Continuous }],
      }),
    });
    const replaceRowsImplementation = defineDataTransformImplementation({
      definition: replaceRows,
      apply: (_rows, operation) => [{ [operation.params.as]: 7 }],
    });

    const result = applyDataTransformsToDataView(sourceView(), [{ kind: 'replace-rows', params: { as: 'value' } }], {
      registries: { transforms: resolveDataTransformRegistry([replaceRows]) },
      dataTransformImplementations: [replaceRowsImplementation],
    }).dataView;

    expect(result.rows).toEqual([{ value: 7 }]);
    expect(result.model).toEqual([{ name: 'value', type: FieldMeasurementType.Continuous }]);
  });

  it('在执行操作之前拒绝未解析的描述符源', () => {
    let applyCalls = 0;
    const invalidOutput = defineDataTransform({
      kind: 'invalid-output',
      paramsSchema: strictObject({ as: NonBlankStringSchema }),
      outputModel: operation => ({
        kind: 'preserve',
        outputs: [{ field: operation.params.as, type: { from: 'missing' } }],
      }),
    });
    const invalidOutputImplementation = defineDataTransformImplementation({
      definition: invalidOutput,
      apply: (rows, operation) => {
        applyCalls += 1;
        return rows.map(row => ({ ...row, [operation.params.as]: 1 }));
      },
    });

    expect(
      () =>
        applyDataTransformsToDataView(sourceView(), [{ kind: 'invalid-output', params: { as: 'value' } }], {
          registries: { transforms: resolveDataTransformRegistry([invalidOutput]) },
          dataTransformImplementations: [invalidOutputImplementation],
        }).dataView,
    ).toThrow('data: output references unknown field "missing"');
    expect(applyCalls).toBe(0);
  });

  it('替换陈旧的证据并观察显式非类型化输出字段的标量类型', () => {
    const untypedReplace = defineDataTransform({
      kind: 'untyped-replace',
      paramsSchema: strictObject({}),
      outputModel: () => ({
        kind: 'replace',
        fields: [{ field: 'derived' }],
      }),
    });
    const untypedReplaceImplementation = defineDataTransformImplementation({
      definition: untypedReplace,
      apply: () => [{ derived: 1 }],
    });

    const result = applyDataTransformsToDataView(sourceView(), [{ kind: 'untyped-replace', params: {} }], {
      registries: { transforms: resolveDataTransformRegistry([untypedReplace]) },
      dataTransformImplementations: [untypedReplaceImplementation],
    }).dataView;

    expect(result.rows).toEqual([{ derived: 1 }]);
    expect(result.model).toEqual([{ name: 'derived', type: 'continuous' }]);
  });

  it('从组键和归约器描述符重建汇总字段', () => {
    const view = createDataView(
      [
        { month: 'Jan', revenue: 2 },
        { month: 'Jan', revenue: 3 },
      ],
      [
        { name: 'month', type: FieldMeasurementType.Categorical },
        { name: 'revenue', type: FieldMeasurementType.Continuous },
      ],
    );

    const result = applyDataTransformsToDataView(view, [
      {
        kind: 'summarize',
        params: {
          groupBy: ['month'],
          metrics: [{ kind: 'sum', field: 'revenue', as: 'totalRevenue' }],
        },
      },
    ]).dataView;

    expect(result.rows).toEqual([{ month: 'Jan', totalRevenue: 5 }]);
    expect(result.model).toEqual([
      { name: 'month', type: FieldMeasurementType.Categorical },
      { name: 'totalRevenue', type: FieldMeasurementType.Continuous },
    ]);
  });
});
