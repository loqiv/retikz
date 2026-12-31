import type { CanonicalTheme } from '@retikz/core';
import { DEFAULT_CANONICAL_THEME, getDefaultCoreThemeTokens, ThemeMode } from '@retikz/core';
import { describe, expect, it } from 'vitest';

import { definePlotTheme, mergePlotDefaults, resolvePlotTheme } from '../../src';
import type { PlotThemeDefinition } from '../../src/contract';
import {
  mergeAxisGuideDefaults,
  resolveLegendGuideTokens,
  resolvePlotAxisDefaults,
  resolvePlotAxisGuideTheme,
  resolvePlotGuideTheme,
} from '../../src/resolve/theme';
import type { IRPlot, IRPlotAxisGuide } from '../../src/schemas';
import { PlotThemeResolutionSchema } from '../../src/schemas';

const themeOf = (name: string | undefined, mode: CanonicalTheme['mode']): CanonicalTheme => ({
  ...(name === undefined ? {} : { name }),
  mode,
  tokens: getDefaultCoreThemeTokens(mode),
  defaults: DEFAULT_CANONICAL_THEME.defaults,
  classes: DEFAULT_CANONICAL_THEME.classes,
});

const resolveAxis = (
  input: Pick<IRPlot, 'defaultPlot' | 'plotRules'>,
  guide: IRPlotAxisGuide,
): ReturnType<typeof mergeAxisGuideDefaults> => {
  const resolution = resolvePlotTheme(themeOf(undefined, ThemeMode.Light), input);
  return mergeAxisGuideDefaults(resolvePlotAxisGuideTheme(resolution, guide.dimension), guide);
};

describe('Plot 主题解析与层级合并', () => {
  it('让 style defaults 高于 Core shared categorical colors，并记录实际来源 layer', () => {
    const style = definePlotTheme({
      name: 'brand',
      resolve: () => ({
        defaults: {
          palette: {
            categorical: ['#brand-categorical'],
          },
        },
      }),
    });

    const result = resolvePlotTheme(themeOf(style.name, ThemeMode.Light), {}, [style]);

    expect(result.defaults.palette).toMatchObject({
      categorical: ['#brand-categorical'],
    });
    expect(result.layers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'neutral', path: '$default/light' }),
        expect.objectContaining({ kind: 'style', path: '$style/brand/light' }),
      ]),
    );
    expect(result.layers.find(layer => layer.kind === 'style')?.defaults).toEqual({
      palette: { categorical: ['#brand-categorical'] },
    });
  });

  it('按 Neutral、style、Source 顺序合并 defaults 与 palette 来源，并整体替换 palette 数组', () => {
    const style = definePlotTheme({
      name: 'brand',
      resolve: () => ({
        defaults: {
          typography: { font: { family: 'serif', size: 14 }, textColor: '#334155' },
          palette: { categorical: ['#style-categorical'], sequential: 'plasma' },
        },
      }),
    });
    const result = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        defaultPlot: {
          typography: { font: { family: 'monospace' } },
          palette: { categorical: ['#source-categorical'] },
        },
      },
      [style],
    );

    expect(result.defaults.typography).toEqual({ font: { family: 'monospace', size: 14 }, textColor: '#334155' });
    expect(result.defaults.palette).toMatchObject({
      categorical: ['#source-categorical'],
      sequential: 'plasma',
    });
    expect(result.layers.map(layer => layer.path)).toEqual(['$default/light', '$style/brand/light', '$spec']);
    expect(result.layers.map(layer => layer.kind)).toEqual(['neutral', 'style', 'source']);
    expect(result.layers.find(layer => layer.kind === 'source')?.defaults).toMatchObject({
      palette: { categorical: ['#source-categorical'] },
    });
  });

  it('自定义主题定义接收有效 Core 主题并贡献 defaults 与 rules', () => {
    let received: CanonicalTheme | undefined;
    const style = definePlotTheme({
      name: 'definition-defaults',
      resolve: theme => {
        received = theme;
        return {
          defaults: { typography: { textColor: theme.tokens.color.foreground.muted } },
          rules: [{ select: { dimension: 'x' }, axis: { grid: false } }],
        };
      },
    });
    const baseDark = getDefaultCoreThemeTokens(ThemeMode.Dark);
    const theme: CanonicalTheme = {
      name: style.name,
      mode: ThemeMode.Dark,
      tokens: {
        ...baseDark,
        color: {
          ...baseDark.color,
          foreground: { ...baseDark.color.foreground, muted: '#6b7280' },
        },
        palette: { ...baseDark.palette, categorical: ['#112233'] },
      },
      defaults: DEFAULT_CANONICAL_THEME.defaults,
      classes: DEFAULT_CANONICAL_THEME.classes,
    };
    const result = resolvePlotTheme(theme, {}, [style]);

    expect(received).toEqual(theme);
    expect(result.defaults.typography?.textColor).toBe('#6b7280');
    expect(result.rules.at(-1)).toMatchObject({
      kind: 'style',
      sourcePath: '$style/definition-defaults/dark',
      path: '$style/definition-defaults/dark/plotRules/0',
    });
  });

  it('按 rule source 顺序追加并按 dimension 重放，后声明规则优先且不污染未命中维度', () => {
    const style = definePlotTheme({
      name: 'brand-rules',
      resolve: () => ({
        rules: [{ select: { dimension: 'x' }, axis: { line: { stroke: '#style-line' } } }],
      }),
    });
    const result = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        plotRules: [
          { select: { dimension: ['x', 'y'] }, axis: { line: { stroke: '#source-line' } } },
          { select: { dimension: 'x' }, axis: { grid: false } },
        ],
      },
      [style],
    );

    expect(result.rules.map(source => source.path)).toEqual([
      '$default/light/plotRules/0',
      '$style/brand-rules/light/plotRules/0',
      '$spec/plotRules/0',
      '$spec/plotRules/1',
    ]);
    expect(result.rules.every(source => source.sourcePath.length > 0)).toBe(true);

    const x = resolvePlotAxisDefaults(result, 'x');
    const y = resolvePlotAxisDefaults(result, 'y');
    const radius = resolvePlotAxisDefaults(result, 'radius');

    expect(x.axis?.line).toMatchObject({ stroke: '#source-line' });
    expect(x.axis?.grid).toBe(false);
    expect(y.axis?.line).toMatchObject({ stroke: '#source-line' });
    expect(y.axis?.grid).toMatchObject({ includeDomain: true });
    expect(radius.axis?.line).toMatchObject({ stroke: 'currentColor' });
    expect(radius.axis?.grid).toBe(false);
  });

  it.each(Object.values(ThemeMode))('%s 默认解析继承 currentColor 单色基线与 Core categorical 调色板', mode => {
    const resolution = resolvePlotTheme(themeOf(undefined, mode), {});

    expect(resolution.defaults).toMatchObject({
      plotArea: { fill: 'none' },
      typography: {
        font: { family: 'sans-serif', size: 12 },
        textColor: 'currentColor',
      },
      axis: {
        line: { stroke: 'currentColor' },
        tickLabels: { textColor: 'currentColor' },
        title: { textColor: 'currentColor' },
        grid: false,
      },
      legend: {
        title: { textColor: 'currentColor' },
        label: { textColor: 'currentColor' },
      },
    });
    expect(resolution.defaults.palette.categorical).toEqual(getDefaultCoreThemeTokens(mode).palette.categorical);
    expect(PlotThemeResolutionSchema.shape.defaults.safeParse(resolution.defaults).success).toBe(true);
  });

  it('neutral defaults 直接消费注入的 CanonicalTheme.tokens.palette.categorical 而非 Core 隐式默认色板', () => {
    const customCategorical = ['#112233', '#445566'] as const;
    const baseLight = getDefaultCoreThemeTokens(ThemeMode.Light);
    const customTheme: CanonicalTheme = {
      mode: ThemeMode.Light,
      tokens: {
        ...baseLight,
        palette: { ...baseLight.palette, categorical: customCategorical },
      },
      defaults: DEFAULT_CANONICAL_THEME.defaults,
      classes: DEFAULT_CANONICAL_THEME.classes,
    };
    const resolution = resolvePlotTheme(customTheme, {});

    expect(resolution.layers.find(layer => layer.kind === 'neutral')?.defaults?.palette?.categorical).toEqual(
      customCategorical,
    );
    expect(resolution.defaults.palette.categorical).toEqual(customCategorical);
  });

  it('未知 style、重复 definition 与 callback cause 均 fail loud', () => {
    expect(() => resolvePlotTheme(themeOf('missing', ThemeMode.Light))).toThrow(
      /Plot theme 'missing' is not registered/,
    );

    const duplicate = definePlotTheme({ name: 'duplicate', resolve: () => ({}) });

    expect(() => resolvePlotTheme(themeOf('duplicate', ThemeMode.Light), {}, [duplicate, duplicate])).toThrow(
      /already registered/,
    );

    const cause = new Error('custom Plot style failed');
    const throwing: PlotThemeDefinition = {
      name: 'throwing',
      resolve: () => {
        throw cause;
      },
    };

    expect(() => resolvePlotTheme(themeOf(throwing.name, ThemeMode.Light), {}, [throwing])).toThrowError(
      expect.objectContaining({ cause }),
    );
  });
});

describe('Plot 引导默认值合并与排版级联', () => {
  it('后来源 typography 覆盖早来源 Axis/Legend 专用文本，显式 guide 字段最高', () => {
    const style = definePlotTheme({
      name: 'early-specialized',
      resolve: () => ({
        defaults: {
          axis: { tickLabels: { textColor: '#style-axis', font: { family: 'serif', size: 10 } } },
          legend: { title: { textColor: '#style-title' }, label: { textColor: '#style-label' } },
        },
      }),
    });
    const resolution = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        defaultPlot: {
          typography: { textColor: '#source-global', font: { family: 'monospace', size: 14 } },
        },
      },
      [style],
    );

    expect(resolution.layers.map(layer => layer.path)).toContain('$style/early-specialized/light');

    const axisTheme = resolvePlotAxisGuideTheme(resolution, 'x');
    const legendTheme = resolvePlotGuideTheme(resolution);

    expect(axisTheme.axis.tickLabels).toMatchObject({
      textColor: '#source-global',
      font: { family: 'monospace', size: 14 },
    });
    expect(legendTheme.legend.title).toMatchObject({ textColor: '#source-global' });
    expect(legendTheme.legend.label).toMatchObject({ textColor: '#source-global' });

    const axis = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      tickLabels: { textColor: '#guide-label' },
    });
    const legend = resolveLegendGuideTokens(legendTheme, {
      label: { textColor: '#guide-legend' },
    });

    expect(axis.tickLabels).toMatchObject({ textColor: '#guide-label' });
    expect(legend.label.textColor).toBe('#guide-legend');
    expect(legend.title.textColor).toBe('#source-global');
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

  it('当主题默认禁用网格时，保留显式轴网格', () => {
    const guide = resolveAxis({ defaultPlot: { axis: { grid: false } } }, { type: 'axis', dimension: 'y', grid: true });

    expect(guide.grid).toBe(true);
  });

  it('轴规则与开放维度匹配，后面的规则获胜', () => {
    const input = {
      plotRules: [
        {
          select: { dimension: ['x', 'radius'] },
          axis: {
            line: false,
            ticks: { mark: false },
            tickLabels: false,
            title: { textColor: '#7c3aed' },
            grid: { stroke: '#94a3b8' },
          },
        },
        { select: { dimension: 'x' }, axis: { tickLabels: { textColor: '#2563eb' }, grid: { stroke: '#ef4444' } } },
      ],
    } satisfies Pick<IRPlot, 'plotRules'>;

    const x = resolveAxis(input, { type: 'axis', dimension: 'x', title: 'x' });
    const radius = resolveAxis(input, { type: 'axis', dimension: 'radius', title: 'r' });

    expect(x.line).toBe(false);
    expect(x.ticks).toMatchObject({ mark: false });
    expect(x.tickLabels).toMatchObject({ textColor: '#2563eb' });
    expect(x.title).toMatchObject({ text: 'x', textColor: '#7c3aed' });
    expect(x.grid).toMatchObject({ stroke: '#ef4444' });
    expect(radius.tickLabels).toBe(false);
    expect(radius.grid).toMatchObject({ stroke: '#94a3b8' });
  });

  it('主题多层级联与局部配置间 orientation 与 rotate 按最高优先级互斥覆盖', () => {
    const xAxis = resolveAxis(
      {
        defaultPlot: {
          axis: {
            tickLabels: { rotate: -45 },
            title: { rotate: 30 },
          },
        },
        plotRules: [
          {
            select: { dimension: 'x' },
            axis: {
              tickLabels: { orientation: 'horizontal' },
              title: { orientation: 'vertical' },
            },
          },
        ],
      },
      { type: 'axis', dimension: 'x', title: 'X' },
    );
    expect(xAxis.tickLabels).toMatchObject({ orientation: 'horizontal' });
    expect(typeof xAxis.tickLabels === 'object' ? xAxis.tickLabels.rotate : undefined).toBeUndefined();
    expect(xAxis.title).toMatchObject({ text: 'X', orientation: 'vertical' });
    expect(typeof xAxis.title === 'object' ? xAxis.title.rotate : undefined).toBeUndefined();

    const localOrientationClearsThemeRotate = resolveAxis(
      {
        defaultPlot: {
          axis: {
            tickLabels: { rotate: -30 },
            title: { rotate: 45 },
          },
        },
      },
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: { orientation: 'vertical' },
        title: { text: 'X', orientation: 'horizontal' },
      },
    );
    expect(localOrientationClearsThemeRotate.tickLabels).toMatchObject({ orientation: 'vertical' });
    expect(
      typeof localOrientationClearsThemeRotate.tickLabels === 'object'
        ? localOrientationClearsThemeRotate.tickLabels.rotate
        : undefined,
    ).toBeUndefined();
    expect(localOrientationClearsThemeRotate.title).toMatchObject({ text: 'X', orientation: 'horizontal' });
    expect(
      typeof localOrientationClearsThemeRotate.title === 'object'
        ? localOrientationClearsThemeRotate.title.rotate
        : undefined,
    ).toBeUndefined();

    const localRotateOverridesThemeOrientation = resolveAxis(
      {
        defaultPlot: {
          axis: {
            tickLabels: { orientation: 'vertical' },
            title: { orientation: 'vertical' },
          },
        },
      },
      {
        type: 'axis',
        dimension: 'x',
        tickLabels: { rotate: 20 },
        title: { text: 'X', rotate: 15 },
      },
    );
    expect(localRotateOverridesThemeOrientation.tickLabels).toMatchObject({ rotate: 20 });
    expect(
      typeof localRotateOverridesThemeOrientation.tickLabels === 'object'
        ? localRotateOverridesThemeOrientation.tickLabels.orientation
        : undefined,
    ).toBeUndefined();
    expect(localRotateOverridesThemeOrientation.title).toMatchObject({ text: 'X', rotate: 15 });
    expect(
      typeof localRotateOverridesThemeOrientation.title === 'object'
        ? localRotateOverridesThemeOrientation.title.orientation
        : undefined,
    ).toBeUndefined();

    const ruleRotateClearsDefaultOrientation = resolveAxis(
      {
        defaultPlot: {
          axis: {
            tickLabels: { orientation: 'vertical' },
            title: { orientation: 'vertical' },
          },
        },
        plotRules: [
          {
            select: { dimension: 'x' },
            axis: {
              tickLabels: { rotate: -15 },
              title: { rotate: 10 },
            },
          },
        ],
      },
      { type: 'axis', dimension: 'x', title: 'X' },
    );
    expect(ruleRotateClearsDefaultOrientation.tickLabels).toMatchObject({ rotate: -15 });
    expect(
      typeof ruleRotateClearsDefaultOrientation.tickLabels === 'object'
        ? ruleRotateClearsDefaultOrientation.tickLabels.orientation
        : undefined,
    ).toBeUndefined();
    expect(ruleRotateClearsDefaultOrientation.title).toMatchObject({ text: 'X', rotate: 10 });
    expect(
      typeof ruleRotateClearsDefaultOrientation.title === 'object'
        ? ruleRotateClearsDefaultOrientation.title.orientation
        : undefined,
    ).toBeUndefined();
  });

  it('轴默认保留本地次要网格语义与 title.padding 局部覆盖', () => {
    const grid = resolveAxis(
      {},
      { type: 'axis', dimension: 'x', grid: { minor: { ticks: { values: [0.5] }, dashOffset: 3 } } },
    ).grid;

    expect(grid).toMatchObject({ includeDomain: true, minor: { ticks: { values: [0.5] }, dashOffset: 3 } });
    expect(
      resolveAxis(
        { defaultPlot: { axis: { title: { padding: 20 } } } },
        { type: 'axis', dimension: 'x', title: { text: 'x', padding: 4 } },
      ).title,
    ).toMatchObject({ padding: 4 });
  });

  it('图例本地样式覆盖 Plot 图例默认值', () => {
    const resolution = resolvePlotTheme(themeOf(undefined, ThemeMode.Light), {
      defaultPlot: { legend: { swatchSize: 20, label: { textColor: '#475569' } } },
    });
    const theme = resolvePlotGuideTheme(resolution);
    const legend = resolveLegendGuideTokens(theme, { swatchSize: 8, label: { textColor: '#dc2626' } });

    expect(legend.swatchSize).toBe(8);
    expect(legend.label.textColor).toBe('#dc2626');
    expect(legend.title.textColor).toBe('currentColor');
  });

  it('局部 textOverflow 整体替换主题默认值，不残留旧 maxLines', () => {
    const resolvedAxis = resolveAxis(
      {
        defaultPlot: {
          typography: { textOverflow: { mode: 'ellipsis', maxLines: 1 } },
          axis: { title: { textOverflow: { mode: 'ellipsis', maxLines: 2 } } },
        },
      },
      {
        type: 'axis',
        dimension: 'x',
        title: { text: 'Revenue', textOverflow: { mode: 'trim' } },
      },
    );

    expect(resolvedAxis.title).toMatchObject({ textOverflow: { mode: 'trim' } });
    expect((resolvedAxis.title as { textOverflow?: { maxLines?: number } }).textOverflow?.maxLines).toBeUndefined();
  });

  it('主题与局部 font 按 Core mergeFont 逐字段继承合并，空 font 不覆盖基线', () => {
    const style = definePlotTheme({
      name: 'font-cascade',
      resolve: () => ({
        defaults: {
          axis: { tickLabels: { font: { family: 'serif', size: 10, weight: 'bold' } } },
        },
      }),
    });
    const resolution = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        defaultPlot: {
          typography: { font: { family: 'monospace' } },
          axis: { title: { font: {} } },
        },
      },
      [style],
    );
    const axisTheme = resolvePlotAxisGuideTheme(resolution, 'x');
    const merged = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      tickLabels: { font: { size: 12 } },
      title: { text: 'Score', font: { weight: 'bold' } },
    });

    expect(merged.tickLabels).toMatchObject({ font: { family: 'monospace', size: 12, weight: 'bold' } });
    expect(merged.title).toMatchObject({ font: { family: 'monospace', weight: 'bold' } });
  });

  it('形状刻度在主题级联与局部覆盖间按 Core mergeGraphicStyle 逐因子合并 opacity', () => {
    const style = definePlotTheme({
      name: 'shape-tick-opacity',
      resolve: () => ({
        defaults: {
          axis: {
            ticks: {
              mark: { kind: 'shape', shape: 'circle', size: 4, opacity: 0.8 },
            },
          },
        },
      }),
    });
    const resolution = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        defaultPlot: {
          axis: {
            ticks: {
              mark: { kind: 'shape', shape: 'circle', opacity: { fill: 0.4 } },
            },
          },
        },
      },
      [style],
    );
    const axisTheme = resolvePlotAxisGuideTheme(resolution, 'x');

    expect(axisTheme.axis.ticks?.mark).toMatchObject({
      kind: 'shape',
      shape: 'circle',
      size: 4,
      opacity: { overall: 0.8, fill: 0.4 },
    });

    const withStrokeOverride = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      ticks: { mark: { kind: 'shape', shape: 'diamond', opacity: { stroke: 0.5 } } },
    });
    expect(withStrokeOverride.ticks).toMatchObject({
      mark: {
        kind: 'shape',
        shape: 'diamond',
        size: 4,
        opacity: { overall: 0.8, fill: 0.4, stroke: 0.5 },
      },
    });

    const withScalarOverride = mergeAxisGuideDefaults(axisTheme, {
      type: 'axis',
      dimension: 'x',
      ticks: { mark: { kind: 'shape', shape: 'circle', opacity: 0.6 } },
    });
    expect(withScalarOverride.ticks).toMatchObject({
      mark: {
        opacity: { overall: 0.6, fill: 0.4 },
      },
    });

    const scalarToScalar = resolveAxis(
      { defaultPlot: { axis: { ticks: { mark: { kind: 'shape', shape: 'circle', opacity: 0.8 } } } } },
      { type: 'axis', dimension: 'x', ticks: { mark: { kind: 'shape', shape: 'circle', opacity: 0.5 } } },
    );
    expect(scalarToScalar.ticks).toMatchObject({ mark: { opacity: 0.5 } });
  });

  it('参数化形状刻度在主题级联中整体替换 shape，不残留旧 params 字段', () => {
    const style = definePlotTheme({
      name: 'shape-tick-atomic',
      resolve: () => ({
        defaults: {
          axis: {
            ticks: {
              mark: {
                kind: 'shape',
                shape: { type: 'polygon', params: { sides: 3, rotate: 90 } },
                size: 4,
              },
            },
          },
        },
      }),
    });
    const resolution = resolvePlotTheme(
      themeOf(style.name, ThemeMode.Light),
      {
        defaultPlot: {
          axis: {
            ticks: {
              mark: {
                kind: 'shape',
                shape: { type: 'polygon', params: { sides: 5 } },
              },
            },
          },
        },
      },
      [style],
    );
    const axisTheme = resolvePlotAxisGuideTheme(resolution, 'x');

    expect(axisTheme.axis.ticks?.mark).toEqual({
      kind: 'shape',
      shape: { type: 'polygon', params: { sides: 5 } },
      size: 4,
    });
  });
});

describe('ADR-041 Spec-First 行为契约（tickLabels.layout 严格结合律）', () => {
  it('A={avoid:[wrap]}, B=auto, C={bounds:false} 两侧分组均产出 {avoid:auto, bounds:false}', () => {
    const a = { axis: { tickLabels: { layout: { avoid: [{ kind: 'wrap' as const }] as [{ kind: 'wrap' }] } } } };
    const b = { axis: { tickLabels: { layout: 'auto' as const } } };
    const c = { axis: { tickLabels: { layout: { bounds: false as const } } } };

    const leftGrouped = mergePlotDefaults(mergePlotDefaults(a, b), c);
    const rightGrouped = mergePlotDefaults(a, mergePlotDefaults(b, c));
    expect(leftGrouped.axis?.tickLabels).toEqual({ layout: { avoid: 'auto', bounds: false } });
    expect(rightGrouped.axis?.tickLabels).toEqual({ layout: { avoid: 'auto', bounds: false } });
  });

  it('T13: bounds 重置物化默认 tolerance:1 / overflow:flush、外层 tickLabels:false 重启用物化 layout、空对象无操作与跨来源优先级', () => {
    // 1. bounds 重置分别物化默认 tolerance: 1 与 overflow: 'flush'
    const bBase = { axis: { tickLabels: { layout: { bounds: { overflow: 'hide' as const, tolerance: 4 } } } } };
    const bReset = { axis: { tickLabels: { layout: 'auto' as const } } };
    const cOverflowOnly = { axis: { tickLabels: { layout: { bounds: { overflow: 'hide' as const } } } } };
    const cToleranceOnly = { axis: { tickLabels: { layout: { bounds: { tolerance: 2 } } } } };

    expect(mergePlotDefaults(mergePlotDefaults(bBase, bReset), cOverflowOnly).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: { overflow: 'hide', tolerance: 1 } },
    });
    expect(mergePlotDefaults(bBase, mergePlotDefaults(bReset, cOverflowOnly)).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: { overflow: 'hide', tolerance: 1 } },
    });
    expect(mergePlotDefaults(mergePlotDefaults(bBase, bReset), cToleranceOnly).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: { overflow: 'flush', tolerance: 2 } },
    });
    expect(mergePlotDefaults(bBase, mergePlotDefaults(bReset, cToleranceOnly)).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: { overflow: 'flush', tolerance: 2 } },
    });

    // 2. 外层 tickLabels: false 遇对象覆盖时物化 layout 重置，阻断低层 wrap 跨预合并泄漏
    const lowWrap = {
      axis: { tickLabels: { layout: { avoid: [{ kind: 'wrap' as const }] as [{ kind: 'wrap' }] } } },
    };
    const disableLabels = { axis: { tickLabels: false as const } };
    const enableGap = { axis: { tickLabels: { gap: 8 } } };
    const enableBoundsFalse = { axis: { tickLabels: { layout: { bounds: false as const } } } };

    expect(mergePlotDefaults(mergePlotDefaults(lowWrap, disableLabels), enableGap).axis?.tickLabels).toEqual({
      gap: 8,
      layout: 'auto',
    });
    expect(mergePlotDefaults(lowWrap, mergePlotDefaults(disableLabels, enableGap)).axis?.tickLabels).toEqual({
      gap: 8,
      layout: 'auto',
    });
    expect(mergePlotDefaults(mergePlotDefaults(lowWrap, disableLabels), enableBoundsFalse).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: false },
    });
    expect(mergePlotDefaults(lowWrap, mergePlotDefaults(disableLabels, enableBoundsFalse)).axis?.tickLabels).toEqual({
      layout: { avoid: 'auto', bounds: false },
    });

    // 3. 空对象 {} 纯无操作；含合法空对象 bounds: {} 时左右分组严格结合律等价（R1 B5）
    expect(mergePlotDefaults(lowWrap, { axis: { tickLabels: { layout: {} } } }).axis?.tickLabels).toEqual(
      lowWrap.axis.tickLabels,
    );
    const emptyA = {};
    const emptyB = { axis: { tickLabels: {} } };
    const emptyC = { axis: { tickLabels: { layout: { avoid: false as const, bounds: {} } } } };
    expect(mergePlotDefaults(mergePlotDefaults(emptyA, emptyB), emptyC)).toEqual(
      mergePlotDefaults(emptyA, mergePlotDefaults(emptyB, emptyC)),
    );
    expect(mergePlotDefaults(mergePlotDefaults(emptyA, emptyB), emptyC)).toEqual({
      axis: { tickLabels: { layout: { avoid: false } } },
    });

    // 4. 跨来源重放优先级：低来源 axisRules(wrap) < 高来源 defaults(stagger) < 局部 guide(hide)
    const lowStyle = definePlotTheme({
      name: 'low-wrap-rule',
      resolve: () => ({
        rules: [
          {
            select: { dimension: 'x' },
            axis: { tickLabels: { layout: { avoid: [{ kind: 'wrap' }] } } },
          },
        ],
      }),
    });
    const res = resolvePlotTheme(
      themeOf(lowStyle.name, ThemeMode.Light),
      {
        defaultPlot: { axis: { tickLabels: { layout: { avoid: [{ kind: 'stagger', rows: 2 }] } } } },
        plotRules: [{ select: { dimension: 'y' }, axis: { tickLabels: { layout: 'auto' } } }],
      },
      [lowStyle],
    );
    const xTheme = resolvePlotAxisGuideTheme(res, 'x');
    expect(xTheme.axis.tickLabels).toMatchObject({ layout: { avoid: [{ kind: 'stagger', rows: 2 }] } });

    const yTheme = resolvePlotAxisGuideTheme(res, 'y');
    expect(yTheme.axis.tickLabels).toMatchObject({ layout: 'auto' });

    const localMerged = mergeAxisGuideDefaults(xTheme, {
      type: 'axis',
      dimension: 'x',
      tickLabels: { layout: { avoid: [{ kind: 'hide', strategy: 'parity' }] } },
    });
    expect(localMerged.tickLabels).toMatchObject({ layout: { avoid: [{ kind: 'hide', strategy: 'parity' }] } });
  });
});
