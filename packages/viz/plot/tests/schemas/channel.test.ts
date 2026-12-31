import {
  ContextualColorSchema,
  CssColorSchema,
  FontSchema,
  FontWeightKeyword,
  NodeLabelPlacement,
  NodeLabelPosition,
  NodeLabelSchema,
  PathLabelPosition,
  PathLabelSchema,
  Side,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import { PointMarkEncodingSchema } from '../../src/schemas';
import {
  ChannelSchema,
  isValidCssColor,
  parsePlotContextualColor,
  parsePlotFontWeight,
  parsePlotNodeLabelPlacement,
  parsePlotNodeLabelPosition,
  parsePlotNodeLabelRotate,
  parsePlotPathLabelPosition,
  PositionBindingSchema,
  PositionEncodingSchema,
  PositionFractionKeyword,
  PositionFractionSchema,
} from '../../src/schemas/channel';

const parseWithCoreSchema = <T>(schema: ZodType<T>, value: unknown): T | undefined => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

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
    { x: { value: 1 }, y: { fraction: 'end' } },
    { x: { value: 1 }, y: { field: 'height' }, z: { fraction: 0.75 } },
  ])('PositionEncodingSchema 接受一维、二维或三维的连续位置角色：%j', position => {
    expect(PositionEncodingSchema.parse(position)).toEqual(position);
  });

  it.each([{}, { y: { value: 1 } }, { x: { value: 1 }, z: { fraction: 'end' } }])(
    'PositionEncodingSchema 拒绝空角色或跳轴位置角色：%j',
    position => {
      expect(PositionEncodingSchema.safeParse(position).success).toBe(false);
    },
  );

  it.each([
    { field: 'a.b' },
    { value: 12 },
    { value: 'May' },
    { fraction: PositionFractionKeyword.Start },
    { fraction: PositionFractionKeyword.Center },
    { fraction: PositionFractionKeyword.End },
    { fraction: 0 },
    { fraction: 0.25 },
    { fraction: 0.5 },
    { fraction: 0.95 },
    { fraction: 1 },
  ])('PositionBindingSchema 接受字段、常量或范围归一化比例输入：%j', input => {
    expect(PositionBindingSchema.parse(input)).toEqual(input);
  });

  it.each([
    { edge: 'start' },
    { edge: 'end' },
    { fraction: 'middle' },
    { fraction: 'top' },
    { fraction: -0.01 },
    { fraction: 1.01 },
    { fraction: Number.NaN },
    { fraction: Number.POSITIVE_INFINITY },
    { field: 'x', value: 1 },
    { field: 'x', fraction: 'start' },
    { value: 1, fraction: 0.5 },
    { field: 'x', scale: 's' },
    { fraction: 0.5, scale: 's' },
  ])('PositionBindingSchema 拒绝旧 edge 键、越界比例、混合来源及比例尺引用：%j', input => {
    expect(PositionBindingSchema.safeParse(input).success).toBe(false);
  });

  it('PositionFractionSchema 独立校验关键字与 [0, 1] 归一化实数', () => {
    expect(PositionFractionSchema.parse('start')).toBe('start');
    expect(PositionFractionSchema.parse('center')).toBe('center');
    expect(PositionFractionSchema.parse('end')).toBe('end');
    expect(PositionFractionSchema.parse(0)).toBe(0);
    expect(PositionFractionSchema.parse(0.5)).toBe(0.5);
    expect(PositionFractionSchema.parse(1)).toBe(1);
    expect(PositionFractionSchema.safeParse(-0.1).success).toBe(false);
    expect(PositionFractionSchema.safeParse(1.1).success).toBe(false);
    expect(PositionFractionSchema.safeParse('middle').success).toBe(false);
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

describe('通道叶子原生校验器与 Core Schema 等价性', () => {
  const sharedInvalidSamples: ReadonlyArray<unknown> = [
    undefined,
    null,
    true,
    false,
    '',
    '   ',
    '\t\n\u00A0',
    'unknown-keyword',
    '700',
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    {},
    ['top'],
    new Date(0),
    Symbol('invalid'),
  ];

  const numberSamples: ReadonlyArray<number> = [-10, -0.01, -0, 0, 0.25, 0.5, 1, 1.01, 400, 700];

  it('isValidCssColor 与 CssColorSchema 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      '#ef4444',
      'red',
      'rgb(1, 2, 3)',
      ' #fff ',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(isValidCssColor(sample)).toBe(CssColorSchema.safeParse(sample).success);
    }
  });

  it('parsePlotContextualColor 与 ContextualColorSchema 及 NodeLabelSchema.shape.textColor 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      '#2563eb',
      'currentColor',
      'red',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      const actual = parsePlotContextualColor(sample);
      expect(actual).toEqual(parseWithCoreSchema(ContextualColorSchema, sample));
      expect(actual).toEqual(parseWithCoreSchema(NodeLabelSchema.shape.textColor, sample));
    }
  });

  it('parsePlotFontWeight 与 FontSchema.shape.weight 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      ...Object.values(FontWeightKeyword),
      'bolder',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(parsePlotFontWeight(sample)).toEqual(parseWithCoreSchema(FontSchema.shape.weight, sample));
    }
  });

  it('parsePlotNodeLabelPlacement 与 NodeLabelSchema.shape.placement 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      ...Object.values(NodeLabelPlacement),
      'center',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(parsePlotNodeLabelPlacement(sample)).toEqual(parseWithCoreSchema(NodeLabelSchema.shape.placement, sample));
    }
  });

  it('parsePlotNodeLabelRotate 与 NodeLabelSchema.shape.rotate 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      'none',
      'radial',
      'tangent',
      'auto',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(parsePlotNodeLabelRotate(sample)).toEqual(parseWithCoreSchema(NodeLabelSchema.shape.rotate, sample));
    }
  });

  it('parsePlotPathLabelPosition 与 PathLabelSchema.shape.position 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      ...Object.values(PathLabelPosition),
      'top',
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(parsePlotPathLabelPosition(sample)).toEqual(parseWithCoreSchema(PathLabelSchema.shape.position, sample));
    }
  });

  it('parsePlotNodeLabelPosition 与 NodeLabelSchema.shape.position 等价', () => {
    const sidePositionSamples: ReadonlyArray<unknown> = [
      ...Object.values(Side).map(side => ({ side })),
      { side: 'left', fraction: 0 },
      { side: 'right', fraction: 0.5 },
      { side: 'bottom', fraction: 1 },
      { side: 'top', fraction: undefined },
      { side: 'top', extra: 1 },
      { side: 'top', extra: undefined },
      { side: 'center' },
      { side: 'top', fraction: -0.1 },
      { side: 'top', fraction: 1.1 },
      { side: 'top', fraction: Number.NaN },
      { side: 'top', fraction: '0.5' },
      { fraction: 0.5 },
    ];
    const samples: ReadonlyArray<unknown> = [
      ...Object.values(NodeLabelPosition),
      ...sidePositionSamples,
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(parsePlotNodeLabelPosition(sample)).toEqual(parseWithCoreSchema(NodeLabelSchema.shape.position, sample));
    }
  });
});
