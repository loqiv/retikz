import { BuiltinDataScale } from '@retikz/data';
import { describe, expect, it } from 'vitest';
import { toJSONSchema } from 'zod';

import * as plot from '../src';
import { BuiltinPlotColorScheme, ColorSchemeNameSchema, PlotScaleTypeSchema } from '../src/schemas';

describe('@retikz/plot 公开接口', () => {
  it.each([
    'INTERPOLATOR_BY_COLOR_SCHEME',
    'lowerPoint',
    'calculateSafeExtent',
    'BUILTIN_SCALE_TYPES',
    'BUILTIN_COLOR_SCHEMES',
    'DEFAULT_PLOT_COLORS',
    'PLOT_SHAPE_PALETTE',
    'createColorSchemeResolver',
    'requireBuiltinColorSchemeInterpolator',
    'buildDatumMeta',
    'decorateDatum',
    'markBase',
    'refineTrackArrangement',
    'buildPointGlyphStyle',
    'hasProjectCell',
    'cellGeometryAnchor',
    'isRenderableCellGeometry',
    'RETIKZ_POLAR_SEGMENT_SAMPLES',
    'isCartesianCoordinateFrame',
    'isCartesian1DCoordinateFrame',
    'isPolarCoordinateFrame',
    'isPolar1DCoordinateFrame',
  ])('内部实现与可变容器 %s 不经包根暴露', key => {
    expect(plot).not.toHaveProperty(key);
  });

  it('包根暴露 ADR-034 通用坐标契约助手', () => {
    expect(plot.DEFAULT_CURVE_SAMPLES).toBe(16);
    expect(typeof plot.canProjectCell).toBe('function');
    expect(typeof plot.projectCoordinateCell).toBe('function');
  });

  it('开放字符串 schema 在 JSON Schema 中保留内置提示并拒绝纯空白', () => {
    expect(toJSONSchema(ColorSchemeNameSchema)).toMatchObject({
      anyOf: [
        { type: 'string', enum: Object.values(BuiltinPlotColorScheme) },
        { type: 'string', minLength: 1 },
      ],
    });
    expect(ColorSchemeNameSchema.parse(BuiltinPlotColorScheme.Viridis)).toBe(BuiltinPlotColorScheme.Viridis);
    expect(ColorSchemeNameSchema.parse('custom.brand')).toBe('custom.brand');
    expect(ColorSchemeNameSchema.safeParse('   ').success).toBe(false);

    expect(toJSONSchema(PlotScaleTypeSchema)).toMatchObject({
      anyOf: [
        { type: 'string', enum: expect.arrayContaining(Object.values(BuiltinDataScale)) },
        { type: 'string', minLength: 1 },
      ],
    });
    expect(PlotScaleTypeSchema.parse('custom.operation')).toBe('custom.operation');
    expect(PlotScaleTypeSchema.safeParse('   ').success).toBe(false);
  });
});
