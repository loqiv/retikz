import { describe, expect, it } from 'vitest';

import * as plot from '../src';
import { builtinColorSchemeInterpolator, createColorSchemeResolver } from '../src/providers';

describe('@retikz/plot 公开接口', () => {
  it('将数据转换定义保存在其所属的包中', () => {
    expect(plot).not.toHaveProperty('DataTransformSchema');
    expect(plot).not.toHaveProperty('StackTransformSchema');
    expect(plot).not.toHaveProperty('PlotTransform');
    expect(plot).not.toHaveProperty('resolvePlotTransformRegistry');
  });

  it('从包根导出构面配置 schema 和视图解析器', () => {
    const publicSurface = plot as Record<string, unknown>;

    expect(publicSurface.PlotFacetConfigurationSchema).toBeDefined();
    expect(publicSurface.PlotViewSchema).toBeDefined();
    expect(publicSurface.ViewTargetSelectorSchema).toBeDefined();
    expect(publicSurface.resolvePlotFacetView).toBeTypeOf('function');
  });

  it('从包根导出 Plot 拥有的构面分区原子', () => {
    const publicSurface = plot as Record<string, unknown>;

    expect(publicSurface.PlotPartitionScalarSchema).toBeDefined();
    expect(publicSurface.PlotPartitionDimensionSchema).toBeDefined();
    expect(publicSurface.PlotFacetOptionsSchema).toBeDefined();
  });

  it('配色扩展按请求隔离，内部实现与可变容器不经包根暴露', () => {
    for (const key of [
      'INTERPOLATOR_BY_COLOR_SCHEME',
      'lowerPoint',
      'safeExtent',
      'BUILTIN_SCALE_TYPES',
      'BUILTIN_COLOR_SCHEMES',
      'DEFAULT_PLOT_COLORS',
      'PLOT_SHAPE_PALETTE',
      'createColorSchemeResolver',
      'builtinColorSchemeInterpolator',
      'datumMeta',
      'decorateDatum',
      'markBase',
      'refineTrackArrangement',
    ]) {
      expect(plot).not.toHaveProperty(key);
    }
    const first = createColorSchemeResolver({ custom: () => '#111111' });
    const second = createColorSchemeResolver({ custom: () => '#222222' });
    expect(first('custom')(0.5)).toBe('#111111');
    expect(second('custom')(0.5)).toBe('#222222');
    expect(() => builtinColorSchemeInterpolator('custom')).toThrow(/unknown color scheme/);
  });

  it('将点字形组装助手保留在内部以下沉标记', () => {
    const publicSurface = plot as Record<string, unknown>;

    expect(publicSurface).not.toHaveProperty('pointGlyphStyle');
  });
});
