import { FieldMeasurementType } from '@retikz/data';
import { describe, expect, it } from 'vitest';

import {
  authoredMarkProperty,
  getChannelField,
  getChannelScale,
  markChannelEncoding,
  markProperty,
  positionValue,
} from '../../src/contract';
import { createMarkValueResolver, MARK_REGISTRY } from '../../src/providers';
import { channelValue, createFieldCollector, labelOf } from '../../src/providers/channel';
import { collectMarkFields, isSingleMark } from '../../src/resolve/mark';
import type { IRPlotChannel } from '../../src/schemas';
import { PointMarkSchema } from '../../src/schemas';

const markContext = { registry: MARK_REGISTRY };

describe('字段编码的消费', () => {
  it('从简写和命名比例绑定读取相同的字段路径', () => {
    const row = { metrics: { value: 7 } };
    expect(channelValue('metrics.value', row)).toBe(7);
    expect(channelValue({ field: 'metrics.value', scale: 'radius' }, row)).toBe(7);
    expect(getChannelField('metrics.value')).toBe('metrics.value');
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
    expect(labelOf('name', { name: 'Alice' })).toBe('name');
    expect(labelOf('name', { name: 'Alice' }, { field: 'name' })).toBe('Alice');
  });

  it('当有效编码没有值时，不会回退到固定文本', () => {
    expect(labelOf('fallback', {}, { field: 'missing' })).toBeUndefined();
    expect(labelOf('fallback', { value: null }, { field: 'value' })).toBeUndefined();
  });

  it('格式化编码值并保留显式运行时标签覆盖', () => {
    expect(
      labelOf(undefined, { value: 1.234 }, { fieldType: 'continuous', field: 'value', displayFormat: '.2f' }),
    ).toBe('1.23');
    expect(
      labelOf(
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
    expect(positionValue({ field: 'value' }, { value: 5 })).toBe(5);
    expect(positionValue({ edge: 'end' })).toBeUndefined();
    expect(positionValue({ field: 'value' }, { value: { edge: 'end' } })).toEqual({ edge: 'end' });
    expect(positionValue({ field: 'value' }, {})).toBeUndefined();
  });

  it('仅抑制有效字段编码所寻址的固定属性', () => {
    const mark = PointMarkSchema.parse({
      type: 'point',
      encodings: { color: 'missing', opacity: { overall: 'alpha' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { color: 'red', opacity: { overall: 0.8, fill: 0.4 } },
      contributeToDomain: false,
    });
    expect(authoredMarkProperty(mark, 'opacity')).toEqual({ overall: 0.8, fill: 0.4 });
    expect(markProperty(mark, 'color')).toBeUndefined();
    expect(markProperty(mark, 'opacity')).toEqual({ fill: 0.4 });
    expect(markChannelEncoding(mark, 'opacity')).toBe('alpha');
    expect(channelValue(markChannelEncoding(mark, 'color'), {})).toBeUndefined();

    const scalarWithFillEncoding = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: { fill: 'alpha' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: 0.4 },
      contributeToDomain: false,
    });
    expect(authoredMarkProperty(scalarWithFillEncoding, 'opacity')).toBe(0.4);
    expect(markProperty(scalarWithFillEncoding, 'opacity')).toBe(0.4);

    const scalarWithOverallEncoding = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: 'alpha', position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: 0.4 },
      contributeToDomain: false,
    });
    expect(authoredMarkProperty(scalarWithOverallEncoding, 'opacity')).toBe(0.4);
    expect(markProperty(scalarWithOverallEncoding, 'opacity')).toBeUndefined();

    const fullyEncodedObject = PointMarkSchema.parse({
      type: 'point',
      encodings: { opacity: { overall: 'a', fill: 'b', stroke: 'c' }, position: { x: { value: 1 }, y: { value: 2 } } },
      properties: { opacity: { overall: 0.8, fill: 0.4 } },
      contributeToDomain: false,
    });
    expect(markChannelEncoding(fullyEncodedObject, 'opacity')).toBe('a');
    expect(markChannelEncoding(fullyEncodedObject, 'opacity.fill')).toBe('b');
    expect(markChannelEncoding(fullyEncodedObject, 'opacity.stroke')).toBe('c');
    expect(markChannelEncoding(fullyEncodedObject, 'fillOpacity')).toBeUndefined();
    expect(markChannelEncoding(fullyEncodedObject, 'strokeOpacity')).toBeUndefined();
    expect(markProperty(fullyEncodedObject, 'opacity')).toBeUndefined();
  });
});

describe('createMarkValueResolver', () => {
  it('未声明编码时不创建字段解析器', () => {
    expect(createMarkValueResolver(undefined, [], { channelName: 'weight', parse: value => value })).toBeUndefined();
  });

  it('解析每行字段标记值', () => {
    const value: IRPlotChannel = 'weight';
    const resolver = createMarkValueResolver<number>(
      value,
      [{ name: 'weight', type: FieldMeasurementType.Continuous }],
      {
        channelName: 'weight',
        expectedFieldType: FieldMeasurementType.Continuous,
        parse: raw => (typeof raw === 'number' ? raw : undefined),
      },
    );

    expect(resolver?.field).toBe('weight');
    expect(resolver?.fieldType).toBe(FieldMeasurementType.Continuous);
    expect(resolver?.resolver({ weight: 9 })).toBe(9);
    expect(resolver?.resolver({ weight: 'bad' })).toBeUndefined();
  });

  it('拒绝意外字段类型', () => {
    const value: IRPlotChannel = 'group';

    expect(() =>
      createMarkValueResolver<number>(value, [{ name: 'group', type: FieldMeasurementType.Categorical }], {
        channelName: 'weight',
        expectedFieldType: FieldMeasurementType.Continuous,
        parse: raw => (typeof raw === 'number' ? raw : undefined),
      }),
    ).toThrow(/weight requires a continuous field/i);
  });
});
