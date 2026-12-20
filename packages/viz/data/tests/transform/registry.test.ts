import { NonBlankStringSchema } from '@retikz/foundation';
import { describe, expect, it } from 'vitest';
import { literal, number, object, strictObject } from 'zod';

import {
  applyDataTransforms,
  collectDataTransformFields,
  defineDataReducer,
  defineDataTransform,
  defineDataTransformImplementation,
  resolveDataReducerRegistry,
  resolveDataTransformImplementationRegistry,
  resolveDataTransformRegistry,
  resolveDataTransforms,
  RetikzDataError,
} from '../../src';

describe('数据变换定义、注册表与字段语义分析', () => {
  it('defineDataTransform 组装 paramsSchema 默认值并经同一注册表执行', () => {
    const multiply = defineDataTransform({
      kind: 'multiply',
      paramsSchema: strictObject({ factor: number().default(2) }),
      inputFields: () => ['value'],
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const implementation = defineDataTransformImplementation({
      definition: multiply,
      apply: (rows, operation) => rows.map(row => ({ ...row, value: Number(row.value) * operation.params.factor })),
    });

    expect(multiply.schema.parse({ kind: 'multiply', params: {} })).toEqual({
      kind: 'multiply',
      params: { factor: 2 },
    });
    expect(
      applyDataTransforms([{ value: 3 }], [{ kind: 'multiply', params: {} }], {
        registries: { transforms: resolveDataTransformRegistry([multiply]) },
        dataTransformImplementations: [implementation],
      }).rows,
    ).toEqual([{ value: 6 }]);
  });

  it('拒绝未注册变换、重复变换注册（含内置名称）以及不匹配的变换实现', () => {
    const custom = defineDataTransform({
      kind: 'custom',
      paramsSchema: object({ value: number() }),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const builtinCollision = defineDataTransform({
      kind: 'density',
      paramsSchema: object({}),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });

    expect(() => applyDataTransforms([{ value: 1 }], [{ kind: 'missing', params: { value: 1 } }])).toThrow(
      /not registered/,
    );
    expect(() => resolveDataTransformRegistry([custom, custom])).toThrow(/duplicate transform registration/);
    expect(() => resolveDataTransformRegistry([builtinCollision])).toThrow(/duplicate transform registration/);

    const registry = resolveDataTransformRegistry([custom]);
    const impl = defineDataTransformImplementation({ definition: custom, apply: rows => rows });
    expect(() => resolveDataTransformImplementationRegistry(registry, [impl, impl])).toThrow(
      /duplicate implementation/,
    );

    const otherCustom = defineDataTransform({
      kind: 'custom',
      paramsSchema: object({ value: number() }),
      outputModel: () => ({ kind: 'preserve', outputs: [] }),
    });
    const mismatched = defineDataTransformImplementation({ definition: otherCustom, apply: rows => rows });
    expect(() => resolveDataTransformImplementationRegistry(registry, [mismatched])).toThrow(RetikzDataError);
  });

  it('collectDataTransformFields 为内置与自定义变换返回准确的输入字段与派生输出字段', () => {
    expect(
      collectDataTransformFields({
        kind: 'summarize',
        params: {
          groupBy: ['region'],
          metrics: [
            { kind: 'sum', field: 'revenue', as: 'total' },
            { kind: 'extent', field: 'price', as: { min: 'low', max: 'high' } },
          ],
        },
      }),
    ).toEqual({
      inputFields: new Set(['region', 'revenue', 'price']),
      derivedOutputs: new Set(['total', 'low', 'high']),
    });

    expect(
      collectDataTransformFields({
        kind: 'relate',
        params: {
          groupBy: ['series'],
          source: { selector: { kind: 'min', by: 'value' }, fields: { x: 'month', y: 'value' } },
          target: { selector: { kind: 'max', by: 'value' }, fields: { x: 'month', y: 'value' } },
          measures: [{ kind: 'difference', field: 'value', as: 'delta', labelAs: 'deltaLabel' }],
        },
      }),
    ).toEqual({
      inputFields: new Set(['series', 'month', 'value']),
      derivedOutputs: new Set(['sourceX', 'sourceY', 'targetX', 'targetY', 'delta', 'deltaLabel']),
    });

    expect(
      collectDataTransformFields({
        kind: 'smooth',
        params: { x: 'time', y: 'value', groupBy: ['series'], xAs: 'tx', yAs: 'ty' },
      }),
    ).toEqual({
      inputFields: new Set(['series', 'time', 'value']),
      derivedOutputs: new Set(['tx', 'ty']),
    });

    const weighted = defineDataReducer({
      kind: 'weighted-sum',
      schema: strictObject({
        kind: literal('weighted-sum'),
        field: NonBlankStringSchema,
        weight: NonBlankStringSchema,
        as: NonBlankStringSchema,
      }),
      inputFields: op => [op.field, op.weight],
      outputs: op => [{ field: op.as, type: 'continuous' }],
    });
    expect(
      collectDataTransformFields(
        {
          kind: 'summarize',
          params: { metrics: [{ kind: 'weighted-sum', field: 'score', weight: 'w', as: 'weighted' }] },
        },
        undefined,
        { registries: { reducers: resolveDataReducerRegistry([weighted]) } },
      ),
    ).toEqual({
      inputFields: new Set(['score', 'w']),
      derivedOutputs: new Set(['weighted']),
    });

    expect(() => collectDataTransformFields({ kind: 'normalize', params: {} })).toThrow(RetikzDataError);
    expect(() => collectDataTransformFields({ kind: 'unknown-transform', params: {} })).toThrow(/not registered/);
  });

  it('resolveDataTransforms 在计算前预检缺失分组字段与自定义 bin 指标碰撞', () => {
    for (const kind of ['sort', 'bin'] as const) {
      expect(() =>
        resolveDataTransforms(
          [{ operation: { kind, params: { field: 'value', groupBy: ['missing'] } } }],
          [{ name: 'value', type: 'continuous' }],
        ),
      ).toThrow(/missing input field/);
    }

    const metric = defineDataReducer({
      kind: 'group-output',
      schema: strictObject({ kind: literal('group-output') }),
      outputs: () => [{ field: 'group', type: 'categorical' }],
    });
    expect(() =>
      resolveDataTransforms(
        [
          {
            operation: {
              kind: 'bin',
              params: { field: 'value', groupBy: ['group'], metrics: [{ kind: 'group-output' }] },
            },
          },
        ],
        [
          { name: 'group', type: 'categorical' },
          { name: 'value', type: 'continuous' },
        ],
        { registries: { reducers: resolveDataReducerRegistry([metric]) } },
      ),
    ).toThrow(/groupBy/);
  });
});
