import { describe, expect, it } from 'vitest';

import * as DataApi from '../src';

describe('数据公开 API', () => {
  it('公开转换编写、验证和执行入口点', () => {
    expect(DataApi.defineDataTransform).toBeTypeOf('function');
    expect(DataApi.defineDataTransformImplementation).toBeTypeOf('function');
    expect(DataApi.createDataTransformExecutor).toBeTypeOf('function');
    expect(DataApi.attachSourceIndex).toBeTypeOf('function');
    expect(DataApi.attachSourceIndices).toBeTypeOf('function');
    expect(DataApi.DataTransformSchema.safeParse({ kind: 'sort', params: { field: 'value' } }).success).toBe(true);
  });

  it.each([
    'coerceNumber',
    'importDataLineageEvents',
    'withGroupProvenance',
    'createTransformSchema',
    'BuiltinFieldReducerOperationKind',
    'BUILTIN_REDUCER_OPERATION_SCHEMAS',
    'BUILTIN_REGRESSION_METHOD_SCHEMAS',
    'applyDensity',
    'binMetricOperations',
    'groupRowsByFields',
    'resolveReducerOperator',
    'applyReducerOperation',
    'selectorInputFields',
    'isIsoDateString',
    'DataTransformPhase',
    'DataTransformBindingClass',
    'DataTransformFieldEffect',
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
  ])('将 %s 保留在其实现所属模块内', name => {
    expect(DataApi).not.toHaveProperty(name);
  });

  it('不公开只读集合构造函数', () => {
    expect(DataApi).not.toHaveProperty('createReadonlyMap');
    expect(DataApi).not.toHaveProperty('createReadonlySet');
  });
});
