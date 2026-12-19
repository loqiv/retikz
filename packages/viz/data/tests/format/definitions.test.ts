import { describe, expect, it } from 'vitest';

import type { FieldMeasurementTypeMap } from '../../src';
import {
  BuiltinDataFieldFormat,
  defineFieldFormat,
  FieldMeasurementType,
  resolveFieldFormats,
  resolveFormatRegistry,
} from '../../src';

/** 读取已注册内置 format；缺失时让测试直接失败 */
const formatOf = (name: string) => {
  const definition = resolveFormatRegistry().get(name);
  if (definition === undefined) throw new Error(`missing test format: ${name}`);
  return definition;
};

describe('字段格式定义与解析', () => {
  it('解析所有内置时间格式并拒绝无效日历与溢出输入', () => {
    const iso = formatOf(BuiltinDataFieldFormat.Iso);
    const epochSeconds = formatOf(BuiltinDataFieldFormat.EpochSeconds);
    const epochMillis = formatOf(BuiltinDataFieldFormat.EpochMillis);
    const slashDate = formatOf(BuiltinDataFieldFormat.SlashDate);

    const earlyDate = new Date(0);
    earlyDate.setUTCFullYear(1, 0, 1);
    earlyDate.setUTCHours(0, 0, 0, 0);

    expect(iso.parse('2024-02-29')).toBe(Date.UTC(2024, 1, 29));
    expect(iso.parse('2023-02-29')).toBeUndefined();
    expect(epochSeconds.parse('1.5')).toBe(1500);
    expect(epochSeconds.parse(Number.MAX_VALUE)).toBeUndefined();
    expect(epochMillis.parse('1500')).toBe(1500);
    expect(slashDate.parse('0001/01/01')).toBe(earlyDate.getTime());
    expect(slashDate.parse('2024/02/29')).toBe(Date.UTC(2024, 1, 29));

    for (const value of ['', 'not-a-date', Number.POSITIVE_INFINITY]) {
      expect(epochSeconds.parse(value)).toBeUndefined();
      expect(epochMillis.parse(value)).toBeUndefined();
    }

    for (const value of ['2023/02/29', '2024/13/01', '2024/01/32', '2024/00/00']) {
      expect(slashDate.parse(value)).toBeUndefined();
    }
  });

  it('解析内置数字字符串和百分比格式', () => {
    const numberString = formatOf(BuiltinDataFieldFormat.NumberString);
    const percent = formatOf(BuiltinDataFieldFormat.Percent);

    expect(numberString.parse(' 1,234.5 ')).toBe(1234.5);
    expect(numberString.parse(12)).toBe(12);
    expect(percent.parse('12.5%')).toBe(0.125);
    expect(percent.parse(50)).toBe(0.5);

    for (const value of ['', 'abc', Number.NaN]) expect(numberString.parse(value)).toBeUndefined();
    for (const value of ['', '50', '%', Number.POSITIVE_INFINITY]) expect(percent.parse(value)).toBeUndefined();
  });

  it('注册自定义格式而不污染默认注册表，并拒绝重复名称', () => {
    const currency = defineFieldFormat({
      name: 'currency',
      type: FieldMeasurementType.Continuous,
      parse: raw => Number(String(raw).replace('$', '')),
    });
    const registry = resolveFormatRegistry([currency]);

    expect(registry.get('currency')?.parse('$12')).toBe(12);
    expect(resolveFormatRegistry().has('currency')).toBe(false);

    const duplicateBuiltin = defineFieldFormat({
      name: BuiltinDataFieldFormat.Percent,
      type: FieldMeasurementType.Continuous,
      parse: () => 0,
    });
    expect(() => resolveFormatRegistry([duplicateBuiltin])).toThrow(
      'data: duplicate field format registration: "percent"',
    );
    expect(() => resolveFormatRegistry([currency, currency])).toThrow(
      'data: duplicate field format registration: "currency"',
    );
  });

  it('仅收集被引用字段的解析器与隐含类型，省略模型时原样复制基础类型', () => {
    const baseTypes: FieldMeasurementTypeMap = new Map([
      ['amount', FieldMeasurementType.Categorical],
      ['createdAt', FieldMeasurementType.Categorical],
    ]);

    const emptyModel = resolveFieldFormats(undefined, baseTypes, new Set(['amount']));
    expect(emptyModel.fieldTypeMap).toEqual(baseTypes);
    expect(emptyModel.fieldTypeMap).not.toBe(baseTypes);
    expect(emptyModel.parsers.size).toBe(0);

    const result = resolveFieldFormats(
      [
        { name: 'amount', format: BuiltinDataFieldFormat.Percent },
        { name: 'createdAt', type: FieldMeasurementType.Temporal, format: BuiltinDataFieldFormat.EpochMillis },
        { name: 'unused', format: 'not-registered' },
      ],
      baseTypes,
      new Set(['amount', 'createdAt']),
    );

    expect(result.fieldTypeMap.get('amount')).toBe(FieldMeasurementType.Continuous);
    expect(result.fieldTypeMap.get('createdAt')).toBe(FieldMeasurementType.Temporal);
    expect(result.parsers.get('amount')?.('25%')).toBe(0.25);
    expect(result.parsers.get('createdAt')?.('1500')).toBe(1500);
    expect(result.parsers.has('unused')).toBe(false);
    expect(baseTypes.get('amount')).toBe(FieldMeasurementType.Categorical);
  });

  it('拒绝未注册格式以及显式类型与格式隐含类型的冲突', () => {
    expect(() =>
      resolveFieldFormats(
        [{ name: 'value', format: 'not-registered' }],
        new Map([['value', FieldMeasurementType.Categorical]]),
        new Set(['value']),
      ),
    ).toThrow('data: field format "not-registered" is not registered');
    expect(() =>
      resolveFieldFormats(
        [{ name: 'value', type: FieldMeasurementType.Categorical, format: BuiltinDataFieldFormat.Percent }],
        new Map([['value', FieldMeasurementType.Categorical]]),
        new Set(['value']),
      ),
    ).toThrow('declares type "categorical" but format "percent" implies "continuous"');
  });
});
