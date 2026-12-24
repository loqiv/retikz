import { describe, expect, it } from 'vitest';

import type { DataRecord, FieldMeasurementTypeMap } from '../../src';
import {
  applyFieldResolver,
  assertAllValuesValid,
  assertBoundData,
  coerceTimestamp,
  coerceValue,
  createDataView,
  FieldMeasurementType,
  hasFieldPath,
  inferCategoryDomain,
  inferFieldType,
  isInvalidNormalizedField,
  physicalFieldPathOf,
  prepareFieldPresenceChecker,
  readFieldPath,
  resolveDataRows,
  resolveFieldTypes,
} from '../../src';

describe('数据模型字段读取、值转换与解析', () => {
  it('在嵌套路径之前解析精确点分键且不命中原型链属性', () => {
    const row: DataRecord = { 'user.age': 42, user: { age: 12 } };

    expect(readFieldPath(row, 'user.age')).toBe(42);
    expect(readFieldPath({ user: { age: 12 } }, 'user.age')).toBe(12);
    expect(readFieldPath({ user: {} }, 'toString')).toBeUndefined();
    expect(readFieldPath({ user: {} }, 'user.constructor')).toBeUndefined();

    const missing = { ...row, 'user.age': undefined };
    const types: FieldMeasurementTypeMap = new Map([['age', 'continuous']]);
    const resolved = resolveDataRows([missing, { user: { age: 12 } }, row], types, { age: 'user.age' });
    expect(resolved.map(item => item.age)).toEqual([undefined, 12, 42]);
  });

  it.each(['0000-02-29', '0001-01-01', '0099-12-31', '0100-01-01'])('保留 ISO 低年份 %s 的完整年份', date => {
    const instant = new Date(`${date}T00:00:00.000Z`);
    expect(coerceTimestamp(date)).toBe(instant.getTime());
    expect(coerceTimestamp(instant.toISOString())).toBe(instant.getTime());
    expect(coerceTimestamp(`${date}T01:00:00+01:00`)).toBe(instant.getTime());
    expect(coerceTimestamp(instant)).toBe(instant.getTime());
  });

  it('未显式映射的字段从自身路径推断，不读取映射对象的同名继承成员', () => {
    const rows = [{ constructor: 12, payload: { when: '2026-01-01' } }];
    const mapping = { date: 'payload.when' };
    const types = resolveFieldTypes(
      [{ name: 'constructor' }, { name: 'date' }],
      rows,
      new Set(['constructor', 'date']),
      mapping,
    );
    expect(types.get('constructor')).toBe(FieldMeasurementType.Continuous);
    expect(resolveDataRows(rows, types, mapping)[0]).toMatchObject({ constructor: 12, date: Date.UTC(2026, 0, 1) });
  });

  it('仅将有限的十进制值与安全整数 bigint 转换为连续数字', () => {
    expect(coerceValue(1.5, FieldMeasurementType.Continuous)).toBe(1.5);
    expect(coerceValue(42n, FieldMeasurementType.Continuous)).toBe(42);
    expect(coerceValue(' 1.2e2 ', FieldMeasurementType.Continuous)).toBe(120);
    expect(coerceValue('.5', FieldMeasurementType.Continuous)).toBe(0.5);

    for (const value of [Number.POSITIVE_INFINITY, 9007199254740993n, '1e999', '-1e999', '', '0x10', '12px', null]) {
      expect(coerceValue(value, FieldMeasurementType.Continuous)).toBeUndefined();
    }
  });

  it('保持分类值 JSON 安全并拒绝非有限数字与缺失值', () => {
    expect(coerceValue('alpha', FieldMeasurementType.Categorical)).toBe('alpha');
    expect(coerceValue(2, FieldMeasurementType.Categorical)).toBe(2);
    expect(coerceValue(true, FieldMeasurementType.Categorical)).toBe('true');
    expect(coerceValue(Number.NaN, FieldMeasurementType.Categorical)).toBeUndefined();
    expect(coerceValue({ label: 'alpha' }, FieldMeasurementType.Categorical)).toBeUndefined();
    expect(coerceValue(undefined, FieldMeasurementType.Categorical)).toBeUndefined();
  });

  it('转换有效时间值并拒绝非法日历日期', () => {
    const stamp = Date.UTC(2024, 1, 29);

    expect(coerceTimestamp(new Date(stamp))).toBe(stamp);
    expect(coerceTimestamp(stamp)).toBe(stamp);
    expect(coerceTimestamp('2024-02-29')).toBe(stamp);
    expect(coerceTimestamp(new Date(Number.NaN))).toBeUndefined();
    expect(coerceTimestamp('2023-02-29')).toBeUndefined();
    expect(coerceValue('2023-02-29', FieldMeasurementType.Temporal)).toBeUndefined();
  });

  it('从非缺失样本推断测量类型并按出现序提取分类域', () => {
    expect(inferFieldType([{ x: null }, { x: 1 }, { x: 2n }], 'x')).toBe(FieldMeasurementType.Continuous);
    expect(inferFieldType([{ x: '2024-01-01' }, { x: new Date(Date.UTC(2024, 1, 1)) }], 'x')).toBe(
      FieldMeasurementType.Temporal,
    );
    expect(inferFieldType([{ nested: { flag: true } }], 'nested.flag')).toBe(FieldMeasurementType.Categorical);
    expect(inferFieldType([{ x: 1 }, { x: 'one' }], 'x')).toBe(FieldMeasurementType.Categorical);
    expect(inferFieldType([{ x: null }, { x: Number.NaN }], 'x')).toBe(FieldMeasurementType.Categorical);
    expect(inferFieldType([], 'x')).toBe(FieldMeasurementType.Categorical);
    expect(inferCategoryDomain(['beta', 2, 'alpha', 'beta', null])).toEqual(['beta', 2, 'alpha']);
    expect(inferCategoryDomain([Number.NaN, Infinity, -Infinity, 1, 'alpha'])).toEqual([1, 'alpha']);
  });

  it('在运行时规范化前拒绝重复或未知的模型字段', () => {
    expect(() =>
      resolveFieldTypes(
        [
          { name: 'value', type: FieldMeasurementType.Continuous },
          { name: 'value', type: FieldMeasurementType.Categorical },
        ],
        [{ value: 1 }],
        new Set(['value']),
      ),
    ).toThrow('data: duplicate field "value" in data.model');
    expect(() => resolveFieldTypes([{ name: 'value' }], [{ other: 1 }], new Set(['other']))).toThrow(
      'data: unknown field "other"',
    );
  });

  it('applyFieldResolver 处理省略回调、物理路径覆盖、模型已声明类型及异常包装', () => {
    const baseTypes: FieldMeasurementTypeMap = new Map([
      ['amount', FieldMeasurementType.Categorical],
      ['group', FieldMeasurementType.Categorical],
    ]);

    const passthrough = applyFieldResolver(baseTypes, {
      userSourceFields: new Set(['amount']),
      dataReference: 'sales',
    });
    expect(passthrough.fieldTypeMap).toBe(baseTypes);
    expect(passthrough.parsers.size).toBe(0);
    expect(passthrough.resolverHit).toBe(false);

    const seen: Array<{ field: string; physicalPath: string; declaredType: string | undefined }> = [];
    const resolved = applyFieldResolver(baseTypes, {
      userSourceFields: new Set(['amount', 'group']),
      model: [{ name: 'amount' }, { name: 'group', type: FieldMeasurementType.Categorical }],
      dataReference: 'sales',
      fieldMap: { amount: 'raw.amount' },
      resolveField: (field, context) => {
        seen.push({ field, physicalPath: context.physicalPath, declaredType: context.declaredType });
        if (field === 'amount') {
          return { type: FieldMeasurementType.Continuous, parse: raw => Number(String(raw).replace('$', '')) };
        }
        return { parse: raw => String(raw).trim() };
      },
    });

    expect(seen).toEqual([
      { field: 'amount', physicalPath: 'raw.amount', declaredType: undefined },
      { field: 'group', physicalPath: 'group', declaredType: FieldMeasurementType.Categorical },
    ]);
    expect(resolved.fieldTypeMap.get('amount')).toBe(FieldMeasurementType.Continuous);
    expect(resolved.parsers.get('amount')?.('$12')).toBe(12);
    expect(resolved.parsers.get('group')?.(' A ')).toBe('A');
    expect(resolved.resolverHit).toBe(true);
    expect(baseTypes.get('amount')).toBe(FieldMeasurementType.Categorical);

    expect(() =>
      applyFieldResolver(new Map([['value', FieldMeasurementType.Categorical]]), {
        userSourceFields: new Set(['value']),
        dataReference: 'source',
        resolveField: () => ({ parse: raw => String(raw) }),
      }),
    ).toThrow('data: resolveField parse for "value" needs a type');

    const cause = new Error('resolver failed');
    expect(() =>
      applyFieldResolver(new Map([['value', FieldMeasurementType.Continuous]]), {
        userSourceFields: new Set(['value']),
        dataReference: 'data',
        resolveField: () => {
          throw cause;
        },
      }),
    ).toThrow(expect.objectContaining({ name: 'RetikzDataError', cause }));
  });

  it('resolveDataRows 按声明类型校对自定义解析器输出、包装异常且不修改源行', () => {
    const source: Array<DataRecord> = [{ raw: { amount: '$12' }, group: true }];
    const normalized = resolveDataRows(
      source,
      new Map([
        ['amount', FieldMeasurementType.Continuous],
        ['group', FieldMeasurementType.Categorical],
      ]),
      { amount: 'raw.amount' },
      new Map([['amount', raw => Number(String(raw).replace('$', ''))]]),
    );

    expect(normalized).toEqual([{ raw: { amount: '$12' }, amount: 12, group: 'true' }]);
    expect(source).toEqual([{ raw: { amount: '$12' }, group: true }]);

    const continuous = resolveDataRows(
      [{ value: 'raw' }],
      new Map([['value', FieldMeasurementType.Continuous]]),
      undefined,
      new Map([['value', () => '12']]),
    );
    const temporal = resolveDataRows(
      [{ value: 'raw' }],
      new Map([['value', FieldMeasurementType.Temporal]]),
      undefined,
      new Map([['value', () => '2026-07-12']]),
    );
    const categorical = resolveDataRows(
      [{ value: 'raw' }],
      new Map([['value', FieldMeasurementType.Categorical]]),
      undefined,
      new Map([['value', () => Number.NaN]]),
    );

    expect(continuous[0].value).toBeUndefined();
    expect(temporal[0].value).toBeUndefined();
    expect(categorical[0].value).toBeUndefined();

    const cause = new Error('parser exploded');
    expect(() =>
      resolveDataRows(
        [{ value: 1 }],
        new Map([['value', FieldMeasurementType.Continuous]]),
        undefined,
        new Map([
          [
            'value',
            () => {
              throw cause;
            },
          ],
        ]),
      ),
    ).toThrow(expect.objectContaining({ name: 'RetikzDataError', cause }));
  });

  it('assertBoundData 与 assertAllValuesValid 分别诊断抽样缺失/非法值及严格逐行错误', () => {
    const types: FieldMeasurementTypeMap = new Map([['value', FieldMeasurementType.Continuous]]);
    const rows: Array<DataRecord> = [{ value: null }, { value: 'bad' }, { value: 3 }];

    expect(() => assertBoundData([], types, 10)).not.toThrow();
    expect(() => assertBoundData(rows, types, 2)).toThrow(
      'data: field "value" has no valid values in the sampled data: 1/2 invalid, 1/2 missing',
    );
    expect(() => assertBoundData(rows, types, 3)).not.toThrow();

    expect(() => assertAllValuesValid([{ value: 1 }, { value: Number.NaN }], types)).toThrow(
      'data: field "value" has missing or invalid at row 1',
    );
    expect(() => assertAllValuesValid([{ value: 1 }, { value: 'bad' }], types)).toThrow(
      'data: field "value" has invalid value "bad" at row 1',
    );
  });

  it('createDataView 观察规范值推断类型，遇 null 或混合类型保持未定，并拒绝非分类字段声明 order', () => {
    expect(() => createDataView([{ value: 1 }], [{ name: 'value', order: 'ascending' }])).toThrow(/order.*categorical/);
    expect(createDataView([{ value: 'M' }], [{ name: 'value', order: ['S', 'M'] }]).model).toEqual([
      { name: 'value', type: 'categorical', order: ['S', 'M'] },
    ]);
    expect(createDataView([{ value: null }, { value: 1 }], [{ name: 'value' }]).model).toEqual([{ name: 'value' }]);
    expect(createDataView([{ value: 1 }, { value: '1' }], [{ name: 'value' }]).model).toEqual([{ name: 'value' }]);
    expect(
      createDataView(
        [],
        [{ name: 'amount' }, { name: 'region', type: 'categorical' }, { name: 'when', type: 'temporal' }],
      ).model,
    ).toEqual([{ name: 'amount' }, { name: 'region', type: 'categorical' }, { name: 'when', type: 'temporal' }]);
  });

  it('physicalFieldPathOf、hasFieldPath、prepareFieldPresenceChecker 与 resolveDataRows 非法值追踪保持一致语义', () => {
    expect(physicalFieldPathOf('amount', { amount: 'metrics.amount' })).toBe('metrics.amount');
    expect(physicalFieldPathOf('amount', {})).toBe('amount');

    const withUndefinedLeaf: DataRecord = { a: { b: undefined } };
    const flatUndefined: DataRecord = { 'a.b': undefined };
    const absent: DataRecord = { a: {} };
    expect(hasFieldPath(withUndefinedLeaf, 'a.b')).toBe(true);
    expect(hasFieldPath(flatUndefined, 'a.b')).toBe(true);
    expect(hasFieldPath(absent, 'a.b')).toBe(false);
    expect(hasFieldPath(absent, 'toString')).toBe(false);
    const checkNested = prepareFieldPresenceChecker('a.b');
    expect(checkNested(withUndefinedLeaf)).toBe(true);
    expect(checkNested(absent)).toBe(false);

    const types: FieldMeasurementTypeMap = new Map([['v', FieldMeasurementType.Continuous]]);
    const rawRows: Array<DataRecord> = [{ v: 10 }, { v: null }, { v: undefined }, { v: 'bad' }];
    const untracked = resolveDataRows(rawRows, types);
    expect(isInvalidNormalizedField(untracked[3], 'v')).toBe(false);

    const tracked = resolveDataRows(rawRows, types, undefined, undefined, { trackInvalidFields: true });
    expect(isInvalidNormalizedField(tracked[0], 'v')).toBe(false);
    expect(isInvalidNormalizedField(tracked[1], 'v')).toBe(false);
    expect(isInvalidNormalizedField(tracked[2], 'v')).toBe(false);
    expect(isInvalidNormalizedField(tracked[3], 'v')).toBe(true);
    // 浅拷贝派生行（如 derive）保留归一化非法标记，且不污染 JSON 序列化
    const derived = { ...tracked[3], extra: 1 };
    expect(isInvalidNormalizedField(derived, 'v')).toBe(true);
    expect(JSON.parse(JSON.stringify(tracked[3]))).toEqual({});
  });
});
