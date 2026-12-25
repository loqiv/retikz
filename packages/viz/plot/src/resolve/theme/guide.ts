import { getNeutralLegendDefaults, getNeutralTypographyDefaults } from '../../providers';
import type {
  IRPlotAxisDefaults,
  IRPlotAxisGuide,
  IRPlotDefaults,
  IRPlotGuideLineStyle,
  IRPlotPaletteResolution,
  IRPlotThemeResolution,
  IRPlotTypographyDefaults,
} from '../../schemas';
import { AxisTickMarkKind, LegendSymbolFit } from '../../schemas';
import { mergeGuideTextStyle, mergeOpacityValue, stripConflictingAxisTextRotation } from './mapping';
import { resolvePlotAxisDefaults } from './token-rule';
import type { CanonicalLegendGuideTokens, CanonicalPlotGuideTheme, LegendStyle } from './types';

const DEFAULT_TYPOGRAPHY: IRPlotTypographyDefaults = getNeutralTypographyDefaults('light');

const NEUTRAL_LEGEND = getNeutralLegendDefaults('light');

const DEFAULT_LEGEND: CanonicalLegendGuideTokens = {
  swatchSize: NEUTRAL_LEGEND.swatchSize ?? 14,
  sampleGap: NEUTRAL_LEGEND.sampleGap ?? 6,
  gap: NEUTRAL_LEGEND.gap ?? 6,
  titleGap: NEUTRAL_LEGEND.titleGap ?? 6,
  rampLength: NEUTRAL_LEGEND.rampLength ?? 100,
  rampThickness: NEUTRAL_LEGEND.rampThickness ?? 12,
  symbolSize: NEUTRAL_LEGEND.symbolSize ?? 14,
  symbolScale: NEUTRAL_LEGEND.symbolScale ?? 1,
  symbolFit: NEUTRAL_LEGEND.symbolFit ?? LegendSymbolFit.Fit,
  title: DEFAULT_TYPOGRAPHY,
  label: DEFAULT_TYPOGRAPHY,
};

type AxisTicksDefaults = NonNullable<IRPlotAxisDefaults['ticks']>;

type AxisTitleDefaults = Exclude<NonNullable<IRPlotAxisDefaults['title']>, false>;

const mergePathStyle = <T extends IRPlotGuideLineStyle>(
  base: IRPlotGuideLineStyle | undefined,
  override: T | undefined,
): T => {
  if (base === undefined) return override === undefined ? ({} as T) : { ...override };
  if (override === undefined) return { ...base } as T;
  return { ...base, ...override };
};

const guideThemeFromDefaults = (
  defaults: IRPlotDefaults,
  palette: IRPlotPaletteResolution,
): CanonicalPlotGuideTheme => {
  const typography = mergeGuideTextStyle(DEFAULT_TYPOGRAPHY, defaults.typography);
  const legend = defaults.legend;

  return {
    ...(defaults.plotArea === undefined ? {} : { plotArea: defaults.plotArea }),
    typography,
    palette,
    axis: defaults.axis ?? {},
    legend: {
      swatchSize: legend?.swatchSize ?? DEFAULT_LEGEND.swatchSize,
      sampleGap: legend?.sampleGap ?? DEFAULT_LEGEND.sampleGap,
      gap: legend?.gap ?? DEFAULT_LEGEND.gap,
      titleGap: legend?.titleGap ?? DEFAULT_LEGEND.titleGap,
      rampLength: legend?.rampLength ?? DEFAULT_LEGEND.rampLength,
      rampThickness: legend?.rampThickness ?? DEFAULT_LEGEND.rampThickness,
      symbolSize: legend?.symbolSize ?? legend?.swatchSize ?? DEFAULT_LEGEND.symbolSize,
      symbolScale: legend?.symbolScale ?? DEFAULT_LEGEND.symbolScale,
      symbolFit: legend?.symbolFit ?? DEFAULT_LEGEND.symbolFit,
      title: mergeGuideTextStyle(typography, legend?.title),
      label: mergeGuideTextStyle(typography, legend?.label),
    },
  };
};

const mergeAxisTicks = (
  theme: IRPlotAxisDefaults['ticks'] | undefined,
  local: IRPlotAxisGuide['ticks'],
): IRPlotAxisGuide['ticks'] => {
  if (theme === undefined) return local;

  const themeMark = theme.mark;

  const lineMarkFromShorthand = (): AxisTicksDefaults['mark'] => {
    const themeLineMark =
      themeMark !== undefined && themeMark !== false && themeMark.kind === AxisTickMarkKind.Line
        ? themeMark
        : undefined;
    const line =
      local?.line === false
        ? false
        : local?.line !== undefined
          ? mergePathStyle(themeLineMark?.line === false ? undefined : themeLineMark?.line, local.line)
          : themeLineMark?.line;

    return {
      ...(themeLineMark ?? { kind: AxisTickMarkKind.Line }),
      ...(local?.length === undefined ? {} : { length: local.length }),
      ...(line === undefined ? {} : { line }),
    };
  };

  const usesLineShorthand = local?.mark === undefined && (local?.length !== undefined || local?.line !== undefined);
  if (usesLineShorthand) {
    const rest = { ...local };
    delete rest.length;
    delete rest.line;

    return { ...rest, mark: lineMarkFromShorthand() } satisfies NonNullable<IRPlotAxisGuide['ticks']>;
  }

  const mark = (() => {
    if (local?.mark === false) return false;
    if (local?.mark === undefined) return themeMark;
    if (themeMark === undefined || themeMark === false || themeMark.kind !== local.mark.kind) return local.mark;
    if (local.mark.kind === AxisTickMarkKind.Line) {
      if (themeMark.kind !== AxisTickMarkKind.Line) return local.mark;

      const line =
        local.mark.line === false
          ? false
          : local.mark.line !== undefined
            ? mergePathStyle(themeMark.line === false ? undefined : themeMark.line, local.mark.line)
            : themeMark.line;

      return { ...themeMark, ...local.mark, ...(line === undefined ? {} : { line }) };
    }

    if (themeMark.kind !== AxisTickMarkKind.Shape) return local.mark;

    const opacity = mergeOpacityValue(themeMark.opacity, local.mark.opacity);
    return { ...themeMark, ...local.mark, ...(opacity === undefined ? {} : { opacity }) };
  })();

  return {
    ...(local ?? {}),
    ...(mark === undefined ? {} : { mark }),
  } satisfies NonNullable<IRPlotAxisGuide['ticks']>;
};

const mergeAxisTickLabels = (
  theme: IRPlotAxisDefaults['tickLabels'] | undefined,
  local: IRPlotAxisGuide['tickLabels'],
  typography: IRPlotTypographyDefaults,
): IRPlotAxisGuide['tickLabels'] => {
  if (local === false) return false;
  if (theme === false && local === undefined) return false;
  if (theme === undefined) return local;
  if (theme === false) {
    return { ...typography, ...local, ...mergeGuideTextStyle(typography, local) };
  }

  const themeTickLabels = stripConflictingAxisTextRotation(theme, local);
  return { ...themeTickLabels, ...(local ?? {}), ...mergeGuideTextStyle(themeTickLabels, local) };
};

const mergeAxisTitle = (
  theme: IRPlotAxisDefaults['title'] | undefined,
  local: IRPlotAxisGuide['title'],
  typography: IRPlotTypographyDefaults,
): IRPlotAxisGuide['title'] => {
  if (local === undefined) return undefined;
  if (theme === false) {
    if (typeof local === 'string') return { text: local, ...typography };
    return {
      ...typography,
      ...local,
      ...mergeGuideTextStyle(typography, local),
    } satisfies Exclude<NonNullable<IRPlotAxisGuide['title']>, string>;
  }
  if (typeof local === 'string') return theme === undefined ? local : { text: local, ...theme };

  const themeTitle: AxisTitleDefaults | undefined =
    theme === undefined ? undefined : stripConflictingAxisTextRotation(theme, local);

  return {
    ...themeTitle,
    ...local,
    ...mergeGuideTextStyle(themeTitle, local),
  } satisfies Exclude<NonNullable<IRPlotAxisGuide['title']>, string>;
};

const mergeAxisGrid = (
  theme: IRPlotAxisDefaults['grid'] | undefined,
  local: IRPlotAxisGuide['grid'],
): IRPlotAxisGuide['grid'] => {
  if (local === false) return false;
  if (theme === undefined) return local;
  if (theme === false) return local ?? false;
  if (local === undefined || local === true) return { ...theme };

  return { ...mergePathStyle(theme, local), ...local };
};

/** 把解析完成的 Plot defaults 转成 guide lowering 消费态 */
export const resolvePlotGuideTheme = (resolution: IRPlotThemeResolution): CanonicalPlotGuideTheme =>
  guideThemeFromDefaults(resolution.defaults, resolution.defaults.palette);

/** 为一个既有 Axis dimension 解析其匹配规则后的 guide 默认值 */
export const resolvePlotAxisGuideTheme = (
  resolution: IRPlotThemeResolution,
  dimension: string,
): CanonicalPlotGuideTheme =>
  guideThemeFromDefaults(resolvePlotAxisDefaults(resolution, dimension), resolution.defaults.palette);

/** 合并 axis guide 的 Plot 视觉默认字段及 grid 视觉与端点默认，保持刻度值、格式化与投影等局部语义不变 */
export const mergeAxisGuideDefaults = (theme: CanonicalPlotGuideTheme, guide: IRPlotAxisGuide): IRPlotAxisGuide => ({
  ...guide,
  ...(theme.axis.line === undefined
    ? {}
    : {
        line:
          guide.line === false
            ? false
            : guide.line === undefined
              ? theme.axis.line
              : mergePathStyle(theme.axis.line === false ? undefined : theme.axis.line, guide.line),
      }),
  ...(theme.axis.ticks === undefined && guide.ticks === undefined
    ? {}
    : { ticks: mergeAxisTicks(theme.axis.ticks, guide.ticks) }),
  tickLabels: mergeAxisTickLabels(
    theme.axis.tickLabels === false
      ? false
      : {
          ...(theme.axis.tickLabels ?? {}),
          ...mergeGuideTextStyle(theme.typography, theme.axis.tickLabels),
        },
    guide.tickLabels,
    theme.typography,
  ),
  ...(guide.title === undefined
    ? {}
    : {
        title: mergeAxisTitle(
          theme.axis.title === false
            ? false
            : {
                ...(theme.axis.title ?? {}),
                ...mergeGuideTextStyle(theme.typography, theme.axis.title),
              },
          guide.title,
          theme.typography,
        ),
      }),
  ...(theme.axis.grid === undefined && guide.grid === undefined
    ? {}
    : { grid: mergeAxisGrid(theme.axis.grid, guide.grid) }),
});

/** 合并 legend guide 的 Plot 视觉默认 token，不参与位置、通道、比例尺与刻度语义字段合并 */
export const resolveLegendGuideTokens = (
  theme: CanonicalPlotGuideTheme,
  local: LegendStyle | undefined,
): CanonicalLegendGuideTokens => ({
  swatchSize: local?.swatchSize ?? theme.legend.swatchSize,
  sampleGap: local?.sampleGap ?? theme.legend.sampleGap,
  gap: local?.gap ?? theme.legend.gap,
  titleGap: local?.titleGap ?? theme.legend.titleGap,
  rampLength: local?.rampLength ?? theme.legend.rampLength,
  rampThickness: local?.rampThickness ?? theme.legend.rampThickness,
  symbolSize: local?.symbolSize ?? local?.swatchSize ?? theme.legend.symbolSize,
  symbolScale: local?.symbolScale ?? theme.legend.symbolScale,
  symbolFit: local?.symbolFit ?? theme.legend.symbolFit,
  title: mergeGuideTextStyle(theme.legend.title, local?.title),
  label: mergeGuideTextStyle(theme.legend.label, local?.label),
});
