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
  ShapeValueSchema,
  Side,
} from '@retikz/core';
import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  isValidCssColor,
  isValidShapeValue,
  parsePlotContextualColor,
  parsePlotFontWeight,
  parsePlotNodeLabelPlacement,
  parsePlotNodeLabelPosition,
  parsePlotNodeLabelRotate,
  parsePlotPathLabelPosition,
} from '../../src/shared';

const parseWithCoreSchema = <T>(schema: ZodType<T>, value: unknown): T | undefined => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

describe('Core 叶子原生校验器与 Core Schema 等价性', () => {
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
      '$color.primary',
      '$palette.blue.500',
      '$invalid',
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
      '$color.primary',
      '$invalid',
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

  it('isValidShapeValue 与 ShapeValueSchema 等价', () => {
    const samples: ReadonlyArray<unknown> = [
      'circle',
      'rectangle',
      'diamond',
      { type: 'polygon', sides: 6 },
      { type: '' },
      ...numberSamples,
      ...sharedInvalidSamples,
    ];
    for (const sample of samples) {
      expect(isValidShapeValue(sample)).toBe(ShapeValueSchema.safeParse(sample).success);
    }
  });
});
