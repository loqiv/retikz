import type { CanonicalTheme } from '@retikz/core';
import { ThemeMode } from '@retikz/core';
import type { IRPlotDefaults } from '@retikz/plot';
import { mergePlotDefaults } from '@retikz/plot';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type { ChartThemeDefinition, ChartThemeResolution, ChartThemeSource } from '../contract';
import type { IRChartDefaults, IRChartSource } from '../schemas';
import { ChartThemeSourceSchema } from '../schemas';

/** 构造 Core mode 对应的 Chart Neutral defaults */
const neutralChartDefaultsOf = (mode: ThemeMode): IRChartDefaults => {
  const isDark = mode === ThemeMode.Dark;
  return {
    background: { fill: isDark ? '#09090B' : '#FFFFFF' },
    layout: { padding: 16, gap: 6 },
    presentation: {
      title: {
        style: {
          textColor: isDark ? '#FAFAFA' : '#09090B',
          font: { family: 'system-ui, Segoe UI, sans-serif', size: 18, weight: 600 },
        },
        layout: { textAlign: 'start', lineHeight: 22 },
      },
      subtitle: {
        style: {
          textColor: isDark ? '#D4D4D8' : '#3F3F46',
          font: { family: 'system-ui, Segoe UI, sans-serif', size: 13, weight: 400 },
        },
        layout: { textAlign: 'start', lineHeight: 18 },
      },
      note: {
        style: {
          textColor: isDark ? '#A1A1AA' : '#71717A',
          font: { family: 'system-ui, Segoe UI, sans-serif', size: 11, weight: 400 },
        },
        layout: { textAlign: 'start', lineHeight: 15 },
      },
      source: {
        style: {
          textColor: isDark ? '#A1A1AA' : '#71717A',
          font: { family: 'system-ui, Segoe UI, sans-serif', size: 11, weight: 500 },
        },
        layout: { textAlign: 'start', lineHeight: 15 },
      },
    },
  };
};

/** 合并 Chart shell 默认片段，font/background 保持正式 Source 覆盖粒度 */
const mergeChartDefaults = (
  base: IRChartDefaults | undefined,
  override: IRChartDefaults | undefined,
): IRChartDefaults => {
  const presentation: NonNullable<IRChartDefaults['presentation']> = {};

  for (const slot of ['title', 'subtitle', 'note', 'source'] as const) {
    const current = base?.presentation?.[slot];
    const next = override?.presentation?.[slot];
    if (current === undefined && next === undefined) continue;

    presentation[slot] = {
      ...(current?.style === undefined && next?.style === undefined
        ? {}
        : {
            style: {
              ...current?.style,
              ...next?.style,
              ...(current?.style?.font === undefined && next?.style?.font === undefined
                ? {}
                : { font: { ...current?.style?.font, ...next?.style?.font } }),
            },
          }),
      ...(current?.layout === undefined && next?.layout === undefined
        ? {}
        : { layout: { ...current?.layout, ...next?.layout } }),
    };
  }

  return {
    ...(base?.background === undefined && override?.background === undefined
      ? {}
      : { background: override?.background ?? base?.background }),
    ...(base?.layout === undefined && override?.layout === undefined
      ? {}
      : { layout: { ...base?.layout, ...override?.layout } }),
    ...(Object.keys(presentation).length === 0 ? {} : { presentation }),
  };
};

/** 按中性基线、命名主题继承链与源内 `defaultChart` 顺序合并 Chart 外壳默认配置，并聚合透传给 Plot 的默认片段 */
export const resolveChartTheme = (
  source: IRChartSource,
  context: Readonly<{
    theme: CanonicalTheme;
    chartThemeDefinitions: ReadonlyArray<ChartThemeDefinition>;
  }>,
): ChartThemeResolution => {
  let defaults = neutralChartDefaultsOf(context.theme.mode);
  let defaultPlot: IRPlotDefaults | undefined;

  for (const definition of context.chartThemeDefinitions) {
    let resolvedSource: ChartThemeSource;
    try {
      resolvedSource = ChartThemeSourceSchema.parse(definition.resolve(context.theme));
    } catch (cause) {
      if (cause instanceof RetikzChartError) throw cause;
      throw new RetikzChartError({
        code: RetikzChartErrorCode.ResolveInputInvalid,
        message: `Chart theme "${definition.name}" resolution failed`,
        details: { path: ['theme', 'name'], theme: definition.name },
        cause,
      });
    }

    defaults = mergeChartDefaults(defaults, resolvedSource.defaults);
    defaultPlot = mergePlotDefaults(defaultPlot, resolvedSource.defaultPlot);
  }

  defaults = mergeChartDefaults(defaults, source.defaultChart);

  return {
    defaults,
    ...(defaultPlot === undefined || Object.keys(defaultPlot).length === 0 ? {} : { defaultPlot }),
    mode: context.theme.mode,
  };
};
