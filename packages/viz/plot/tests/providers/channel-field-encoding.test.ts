import { createDataView, FieldMeasurementType } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import {
  getChannelField,
  getChannelScale,
  getMarkChannelEncoding,
  getUnencodedMarkProperty,
  readPositionValue,
} from '../../src/contract';
import { MARK_REGISTRY } from '../../src/providers';
import { createChannelMappingCapabilities, resolveLabelText } from '../../src/resolve/channel';
import { collectMarkFields, createFieldCollector, isSingleMark } from '../../src/resolve/mark';
import { PointMarkSchema } from '../../src/schemas';

const markContext = { registry: MARK_REGISTRY };

describe('字段编码的消费', () => {
  it('从简写和命名比例绑定读取相同的字段路径', () => {
    expect(getChannelField('metrics.value')).toBe('metrics.value');
    expect(getChannelField({ field: 'metrics.value', scale: 'radius' })).toBe('metrics.value');
    expect(getChannelScale('metrics.value')).toBeUndefined();
    expect(getChannelScale({ field: 'metrics.value', scale: 'radius' })).toBe('radius');
  });

  it('收集字段依赖关系，而不将比例名称视为数据字段', () => {
    const fields = new Set<string>();
    const collector = createFieldCollector(fields);
    collector.addChannel('value');
    collector.addChannel({ field: 'group', scale: 'palette' });
    collector.addChannel(undefined);
    collector.addChannel('value');
    expect([...fields]).toEqual(['value', 'group']);
  });

  it('使用字面量属性文本，而不将其解释为字段路径', () => {
    expect(resolveLabelText('name', { name: 'Alice' })).toBe('name');
    expect(resolveLabelText('name', { name: 'Alice' }, { field: 'name' })).toBe('Alice');
  });

  it('当有效编码没有值时，不会回退到固定文本', () => {
    expect(resolveLabelText('fallback', {}, { field: 'missing' })).toBeUndefined();
    expect(resolveLabelText('fallback', { value: null }, { field: 'value' })).toBeUndefined();
  });

  it('格式化编码值并保留显式运行时标签覆盖', () => {
    expect(
      resolveLabelText(undefined, { value: 1.234 }, { fieldType: 'continuous', field: 'value', displayFormat: '.2f' }),
    ).toBe('1.23');
    expect(
      resolveLabelText(
        'fixed',
        { value: 1 },
        {
          fieldType: 'continuous',
          resolveLabel: () => 'runtime',
          field: 'value',
          displayFormat: '.2f',
        },
      ),
    ).toBe('runtime');
  });

  it('将非位置字段视为注释的数据依赖项', () => {
    const mark = PointMarkSchema.parse({
      type: 'point',
      properties: {},
      encodings: {
        color: { field: 'group', scale: 'palette' },
        opacity: { fill: 'alpha' },
        position: { x: { value: 1 }, y: { value: 2 } },
      },
      contributeToDomain: false,
    });
    expect(isSingleMark(mark, markContext)).toBe(false);
    const fields = new Set<string>();
    collectMarkFields(mark, createFieldCollector(fields), markContext);
    expect([...fields].sort()).toEqual(['alpha', 'group']);
  });

  it('不将数据单元格中的对象视为注释位置指令', () => {
    expect(readPositionValue({ field: 'value' }, { value: 5 })).toBe(5);
    expect(readPositionValue({ edge: 'end' })).toBeUndefined();
    expect(readPositionValue({ field: 'value' }, { value: { edge: 'end' } })).toEqual({ edge: 'end' });
    expect(readPositionValue({ field: 'value' }, {})).toBeUndefined();
  });

  it('仅抑制有效字段编码所寻址的固定属性', () => {
    const mark = PointMarkSchema.parse({
      type: 'point',
      encodings: { color: 'missing', opacity: { overall: 'alpha' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { color: 'red', opacity: { overall: 0.8, fill: 0.4 } },
      contributeToDomain: false,
    });
    expect(getUnencodedMarkProperty(mark, 'color')).toBeUndefined();
    expect(getUnencodedMarkProperty(mark, 'opacity')).toEqual({ fill: 0.4 });
    expect(getMarkChannelEncoding(mark, 'opacity')).toBe('alpha');
    expect(getMarkChannelEncoding(mark, 'color')).toBe('missing');

    const scalarWithFillEncoding = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: { fill: 'alpha' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: 0.4 },
      contributeToDomain: false,
    });
    expect(getUnencodedMarkProperty(scalarWithFillEncoding, 'opacity')).toBe(0.4);

    const scalarWithOverallEncoding = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: 'alpha', position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: 0.4 },
      contributeToDomain: false,
    });
    expect(getUnencodedMarkProperty(scalarWithOverallEncoding, 'opacity')).toBeUndefined();

    const fullyEncodedObject = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: { overall: 'a', fill: 'b', stroke: 'c' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: { overall: 0.8, fill: 0.4 } },
      contributeToDomain: false,
    });
    expect(getMarkChannelEncoding(fullyEncodedObject, 'opacity')).toBe('a');
    expect(getMarkChannelEncoding(fullyEncodedObject, 'opacity.fill')).toBe('b');
    expect(getMarkChannelEncoding(fullyEncodedObject, 'opacity.stroke')).toBe('c');
    expect(getMarkChannelEncoding(fullyEncodedObject, 'fillOpacity')).toBeUndefined();
    expect(getMarkChannelEncoding(fullyEncodedObject, 'strokeOpacity')).toBeUndefined();
    expect(getUnencodedMarkProperty(fullyEncodedObject, 'opacity')).toBeUndefined();

    // 结构字段（order / series）不得抢占同名自定义扩展通道
    const pathWithStructuralFields = {
      type: 'path',
      encodings: {
        position: { x: { field: 'x' }, y: { field: 'y' } },
        order: 'date',
        series: 'group',
        channels: { order: 'customOrder' },
      },
    } as const;
    expect(getMarkChannelEncoding(pathWithStructuralFields, 'order')).toBe('customOrder');
    expect(getMarkChannelEncoding(pathWithStructuralFields, 'series')).toBeUndefined();
  });
});

describe('ChannelMappingCapabilities.direct 与 attribute 契约', () => {
  const buildMapping = (field: string, fieldType?: FieldMeasurementType) =>
    createChannelMappingCapabilities({
      channel: 'weight',
      field,
      fieldType,
      fieldOrder: undefined,
      scale: undefined,
      dataView: createDataView([], fieldType === undefined ? [] : [{ name: field, type: fieldType }]),
      resolveScaleMapping: () => {
        throw new Error('unused');
      },
      resolveChannelScale: () => {
        throw new Error('unused');
      },
      resolveCategoryDomain: () => [],
      resolveColorScheme: () => () => '#000000',
      palette: undefined,
    });

  it('direct 逐行解析字段值并校验预期字段类型', () => {
    const resolution = buildMapping('weight', FieldMeasurementType.Continuous).direct<number>({
      expectedFieldType: FieldMeasurementType.Continuous,
      parse: raw => (typeof raw === 'number' ? raw : undefined),
    });

    expect(resolution.evaluate({ weight: 9 })).toBe(9);
    expect(resolution.evaluate({ weight: 'bad' })).toBeUndefined();

    expect(() =>
      buildMapping('group', FieldMeasurementType.Categorical).direct<number>({
        expectedFieldType: FieldMeasurementType.Continuous,
        parse: raw => (typeof raw === 'number' ? raw : undefined),
      }),
    ).toThrow(/weight requires a continuous field/i);
  });

  it('attribute 既无绑定 scale 又未传 operation 时 fail-loud', () => {
    expect(() => buildMapping('weight', FieldMeasurementType.Continuous).attribute()).toThrow(
      /mapping\.attribute requires a bound scale or operation/,
    );
  });
});
