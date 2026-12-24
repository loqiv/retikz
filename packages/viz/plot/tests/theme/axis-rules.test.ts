import { DEFAULT_CANONICAL_THEME, getDefaultCoreThemeColors, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import {
  mergeAxisGuideDefaults,
  resolvePlotAxisDefaults,
  resolvePlotAxisGuideTheme,
  resolvePlotTheme,
} from '../../src/resolve/theme';
import { PlotAxisRuleSchema } from '../../src/schemas';

const theme = {
  mode: ThemeMode.Light,
  colors: getDefaultCoreThemeColors(ThemeMode.Light),
};

describe('Plot 轴 Source 规则', () => {
  it('schema 拒绝空或重复的维度以及空的视觉规则', () => {
    for (const rule of [
      { select: { dimension: '' }, axis: { line: false } },
      { select: { dimension: [] }, axis: { line: false } },
      { select: { dimension: ['x', 'x'] }, axis: { line: false } },
      { select: { dimension: 'x' }, axis: {} },
    ]) {
      expect(PlotAxisRuleSchema.safeParse(rule).success).toBe(false);
    }
  });

  it('仅匹配已有 dimension 的 defaults，并按声明顺序覆盖', () => {
    const resolution = resolvePlotTheme(theme, {
      plotRules: [
        { select: { dimension: ['x', 'y'] }, axis: { line: { stroke: '#first' } } },
        { select: { dimension: 'x' }, axis: { line: { stroke: '#second' }, grid: false } },
      ],
    });

    const x = resolvePlotAxisDefaults(resolution, 'x');
    const y = resolvePlotAxisDefaults(resolution, 'y');
    const radius = resolvePlotAxisDefaults(resolution, 'radius');

    expect(x.axis?.line).toMatchObject({ stroke: '#second' });
    expect(x.axis?.grid).toBe(false);
    expect(y.axis?.line).toMatchObject({ stroke: '#first' });
    expect(y.axis?.grid).toMatchObject({ includeDomain: true });
    expect(radius.axis?.line).toMatchObject({ stroke: 'currentColor' });
    expect(radius.axis?.grid).toBe(false);
  });

  it('主题关闭 axis.title / tickLabels 后，局部显式重启仍继承 theme.typography 基线', () => {
    const themeRes = resolvePlotTheme(DEFAULT_CANONICAL_THEME, {
      defaultPlot: {
        typography: { font: { family: 'Georgia', size: 15 }, textColor: '#123456' },
        axis: { title: false, tickLabels: false },
      },
    });
    const axisTheme = resolvePlotAxisGuideTheme(themeRes, 'x');
    const merged = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      title: 'Score',
      tickLabels: { format: '.1f' },
    });
    expect(merged.title).toMatchObject({
      text: 'Score',
      font: { family: 'Georgia', size: 15 },
      textColor: '#123456',
    });
    expect(merged.tickLabels).toMatchObject({
      format: '.1f',
      font: { family: 'Georgia', size: 15 },
      textColor: '#123456',
    });

    const hidden = mergeAxisGuideDefaults(axisTheme, { type: 'axis', dimension: 'x' });
    expect(hidden.tickLabels).toBe(false);
    expect(hidden.title).toBeUndefined();
  });
});
