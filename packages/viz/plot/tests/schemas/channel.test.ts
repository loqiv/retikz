import { describe, expect, it } from 'vitest';

import { PointMarkEncodingSchema } from '../../src/schemas';
import { ChannelSchema, PositionEncodingSchema, PositionBindingSchema } from '../../src/schemas/channel';

describe('通道与位置编码 schema 联合边界', () => {
  it('ChannelSchema 接受嵌套字段路径和显式比例尺绑定', () => {
    expect(ChannelSchema.parse('user.age')).toBe('user.age');
    const binding = { field: 'continent', scale: 'col' };
    expect(ChannelSchema.parse(binding)).toEqual(binding);
  });

  it.each([{ value: 0 }, { field: 'x' }, { field: 'x', value: 1 }])(
    'ChannelSchema 拒绝常量与无比例尺或混合绑定：%j',
    input => {
      expect(ChannelSchema.safeParse(input).success).toBe(false);
    },
  );

  it.each([
    { x: { field: 'theta' } },
    { x: { value: 1 }, y: { edge: 'end' } },
    { x: { value: 1 }, y: { field: 'height' }, z: { edge: 'end' } },
  ])('PositionEncodingSchema 接受一维、二维或三维的连续位置角色：%j', position => {
    expect(PositionEncodingSchema.parse(position)).toEqual(position);
  });

  it.each([{}, { y: { value: 1 } }, { x: { value: 1 }, z: { edge: 'end' } }])(
    'PositionEncodingSchema 拒绝空角色或跳轴位置角色：%j',
    position => {
      expect(PositionEncodingSchema.safeParse(position).success).toBe(false);
    },
  );

  it.each([{ field: 'a.b' }, { value: 12 }, { value: 'May' }, { edge: 'start' }, { edge: 'end' }])(
    'PositionBindingSchema 接受字段、常量或边缘输入：%j',
    input => {
      expect(PositionBindingSchema.parse(input)).toEqual(input);
    },
  );

  it.each([
    { field: 'x', value: 1 },
    { value: 1, edge: 'start' },
    { field: 'x', scale: 's' },
  ])('PositionBindingSchema 拒绝混合来源及比例尺引用：%j', input => {
    expect(PositionBindingSchema.safeParse(input).success).toBe(false);
  });

  it('OpacityEncodingSchema 与简写标签列表保持联合互斥', () => {
    const labelList = ['name', { font: { size: 'size', weight: { field: 'w', scale: 'weightScale' } } }];
    expect(PointMarkEncodingSchema.parse({ label: labelList })).toEqual({ label: labelList });

    expect(PointMarkEncodingSchema.parse({ opacity: 'alpha' })).toEqual({ opacity: 'alpha' });
    expect(PointMarkEncodingSchema.parse({ opacity: { field: 'alpha', scale: 'a' } })).toEqual({
      opacity: { field: 'alpha', scale: 'a' },
    });
    expect(PointMarkEncodingSchema.parse({ opacity: { fill: 'f', stroke: 's' } })).toEqual({
      opacity: { fill: 'f', stroke: 's' },
    });
    expect(PointMarkEncodingSchema.safeParse({ opacity: { field: 'alpha', fill: 'f' } }).success).toBe(false);
    expect(PointMarkEncodingSchema.safeParse({ opacity: {} }).success).toBe(false);
    expect(PointMarkEncodingSchema.safeParse({ label: { font: {} } }).success).toBe(false);
  });
});
