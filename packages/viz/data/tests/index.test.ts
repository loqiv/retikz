import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import * as DataApi from '../src';
import { BuiltinDataFieldFormat, BuiltinDataTransform, FieldDefinitionSchema } from '../src';
import { ReducerOperationSchema } from '../src/operators/reducer';
import { SelectorOperationSchema } from '../src/operators/selector';
import { CustomDataTransformSchema, DataTransformSchema } from '../src/transform';

describe('包根公开面', () => {
  it.each([
    'coerceNumber',
    'importDataLineageEvents',
    'withGroupProvenance',
    'createTransformSchema',
    'BUILTIN_REDUCER_OPERATION_SCHEMAS',
    'BUILTIN_REGRESSION_METHOD_SCHEMAS',
    'applyDensity',
    'binMetricOperations',
    'groupRowsByFields',
    'resolveReducerOperator',
    'isIsoDateString',
    'BUILTIN_DATA_TRANSFORMS',
    'BUILTIN_DATA_TRANSFORM_IMPLEMENTATIONS',
    'BUILTIN_DATA_REDUCERS',
    'BUILTIN_DATA_REDUCER_IMPLEMENTATIONS',
    'BUILTIN_DATA_SELECTORS',
    'BUILTIN_DATA_SELECTOR_IMPLEMENTATIONS',
    'BUILTIN_DATA_REGRESSIONS',
    'BUILTIN_DATA_REGRESSION_IMPLEMENTATIONS',
    'BUILTIN_FORMATS',
    'BUILTIN_FIELD_ORDERS',
    'BUILTIN_SCALES',
    'DEFAULT_DATA_TRANSFORM_CONTEXT',
    'resolveDataTransformOutputModel',
    'ScaleRangeSchema',
    'ingestDataTransformResult',
    'SOURCE_INDEX',
    'SOURCE_INDICES',
    'SortTransformSchema',
    'StackParamsSchema',
    'QuantileBandReducerOperationSchema',
    'OutsideQuantileBandSelectorOperationSchema',
    'createReadonlyMap',
  ])('将内部实现 %s 保留在所属模块内，不从包根公开', name => {
    expect(DataApi).not.toHaveProperty(name);
  });
});

describe('跨子域开放字符串 schema', () => {
  it('为字段格式提供内置枚举提示并放行自定义名称', () => {
    expect(toJSONSchema(FieldDefinitionSchema.options[0]).properties?.format).toMatchObject({
      anyOf: [
        { type: 'string', enum: Object.values(BuiltinDataFieldFormat) },
        { type: 'string', minLength: 1 },
      ],
    });
    expect(FieldDefinitionSchema.parse({ name: 'value', format: BuiltinDataFieldFormat.NumberString }).format).toBe(
      BuiltinDataFieldFormat.NumberString,
    );
    expect(FieldDefinitionSchema.parse({ name: 'value', format: 'custom.currency' }).format).toBe('custom.currency');
    expect(() => FieldDefinitionSchema.parse({ name: 'value', format: '   ' })).toThrow();
  });

  it('保持变换类型开放并提供内置提示，同时禁止自定义变换占用内置名称', () => {
    expect(toJSONSchema(CustomDataTransformSchema).properties?.kind).toMatchObject({
      anyOf: [
        { type: 'string', enum: Object.values(BuiltinDataTransform) },
        { type: 'string', minLength: 1 },
      ],
    });
    const custom = { kind: 'custom.operation', params: { parameter: 2 } };
    const builtin = { kind: 'sort', params: { field: 'value' } };
    expect(DataTransformSchema.parse(custom)).toEqual(custom);
    expect(DataTransformSchema.parse(builtin)).toMatchObject(builtin);
    expect(() => DataTransformSchema.parse({ kind: '   ', params: {} })).toThrow();
    expect(() => CustomDataTransformSchema.parse(builtin)).toThrow();
  });

  it.each([
    ['reducer', ReducerOperationSchema, { kind: 'count', as: 'count' }],
    ['selector', SelectorOperationSchema, { kind: 'first' }],
  ] as const)('通过完整 schema 验证内置与自定义 %s 操作', (_label, schema, builtin) => {
    const custom = { kind: 'custom.operation', parameter: 2 };
    expect(schema.parse(custom)).toEqual(custom);
    expect(schema.parse(builtin)).toMatchObject(builtin);
    expect(() => schema.parse({ kind: '   ' })).toThrow();
  });
});
