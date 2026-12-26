import type { IRGraphicStyle } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { isRecord } from '@retikz/foundation';

import type {
  IRPlotAxisDefaults,
  IRPlotDefaults,
  IRPlotThemeResolution,
  IRPlotTypographyDefaults,
} from '../../schemas';

const mergeOpacity = (
  base: IRGraphicStyle['opacity'],
  override: IRGraphicStyle['opacity'],
): IRGraphicStyle['opacity'] => {
  if (override === undefined) return base;
  if (base === undefined) return override;
  if (typeof base === 'number' && typeof override === 'number') return override;
  return mergeGraphicStyle({ opacity: base }, { opacity: override }).opacity;
};

const hasDefinedValue = (value: unknown, field?: string): boolean => {
  if (value === undefined) return false;
  if (value === null || typeof value !== 'object') return true;
  if (Array.isArray(value)) return value.length > 0;
  if (field === 'border') return true;

  return Object.entries(value).some(([key, child]) => hasDefinedValue(child, key));
};

const discriminatorOf = (value: Record<string, unknown>): string | undefined => {
  const kind = value.kind;
  if (typeof kind === 'string') return kind;

  const type = value.type;

  return typeof type === 'string' ? type : undefined;
};

const stripAxisTextRotation = <TBase extends { orientation?: unknown; rotate?: unknown }>(
  base: TBase,
  override: { orientation?: unknown; rotate?: unknown } | undefined,
): TBase => {
  if (override === undefined) return base;
  if (override.orientation !== undefined && override.rotate === undefined) {
    const next = { ...base };
    delete next.rotate;
    return next;
  }
  if (override.rotate !== undefined && override.orientation === undefined) {
    const next = { ...base };
    delete next.orientation;
    return next;
  }

  return base;
};

/** 合并两个正式 Source 值；`opacity` 存在因子对象时复用 Core `mergeGraphicStyle` 按因子合并，数组、标量、`false`、`null`、`textOverflow`、`shape` 及不同判别值对象整体替换，空对象与空 `font` 不覆盖 */
const mergeSourceValue = (base: unknown, override: unknown, field: string | undefined = undefined): unknown => {
  if (override === undefined || !hasDefinedValue(override, field)) return base;
  if (field === 'opacity' && (isRecord(base) || isRecord(override))) {
    return mergeOpacity(base as IRGraphicStyle['opacity'], override as IRGraphicStyle['opacity']);
  }
  if (field === 'textOverflow' || field === 'shape') return override;
  if (!isRecord(base) || !isRecord(override)) return override;

  const baseDiscriminator = discriminatorOf(base);
  const overrideDiscriminator = discriminatorOf(override);
  if (
    baseDiscriminator !== undefined &&
    overrideDiscriminator !== undefined &&
    baseDiscriminator !== overrideDiscriminator
  ) {
    return override;
  }

  const merged: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const next = mergeSourceValue(merged[key], value, key);
    if (next !== undefined) merged[key] = next;
  }

  if (field === 'tickLabels' || field === 'title') {
    return stripAxisTextRotation(merged, override);
  }

  return merged;
};

const mergeTextStyle = <T extends object>(base: T | undefined, override: object | undefined): T =>
  (mergeSourceValue(base ?? {}, override) ?? {}) as T;

const hasPlotDefaultsValue = (defaults: IRPlotDefaults | undefined): boolean =>
  defaults !== undefined && hasDefinedValue(defaults);

const typographyAppliedToAxis = (
  axis: IRPlotAxisDefaults | undefined,
  typography: IRPlotTypographyDefaults,
): IRPlotAxisDefaults | undefined => {
  if (axis === undefined) return undefined;

  const result: IRPlotAxisDefaults = { ...axis };
  if (axis.tickLabels !== undefined && axis.tickLabels !== false) {
    result.tickLabels = mergeTextStyle(axis.tickLabels, typography);
  }

  if (axis.title !== undefined && axis.title !== false) {
    result.title = mergeTextStyle(axis.title, typography);
  }

  return result;
};

const typographyAppliedToLegend = (
  legend: IRPlotDefaults['legend'],
  typography: IRPlotTypographyDefaults,
): IRPlotDefaults['legend'] | undefined => {
  if (legend === undefined) return undefined;

  return {
    ...legend,
    ...(legend.title === undefined ? {} : { title: mergeTextStyle(legend.title, typography) }),
    ...(legend.label === undefined ? {} : { label: mergeTextStyle(legend.label, typography) }),
  };
};

/** 根据覆盖层的 orientation / rotate 显式配置，清除基线中会被取代的互斥旋转字段 */
export const stripConflictingAxisTextRotation = stripAxisTextRotation;

/** 合并图形不透明度；当任一侧为因子对象时复用 Core `mergeGraphicStyle` 按因子继承，双标量保持标量形态 */
export const mergeOpacityValue = mergeOpacity;

/**
 * 按字段粒度合并两份 Plot 视觉默认配置
 * @description `font` 与其余常规对象逐字段合并，`opacity` 含因子对象时复用 Core `mergeGraphicStyle` 按因子合并；数组、标量、`false`、`null`、`textOverflow`、`shape` 以及不同判别值的对象整体替换；空对象与空 `font` 不覆盖基线
 * @param base 基础 Plot 默认配置
 * @param override 稀疏覆盖配置
 * @returns 合并后的新 Plot 默认配置对象
 */
export const mergePlotDefaults = (
  base: IRPlotDefaults | undefined,
  override: IRPlotDefaults | undefined,
): IRPlotDefaults => mergeSourceValue(base ?? {}, override) ?? {};

/** 合并 guide 文本样式；`font` 逐字段继承合并，`textOverflow` 作为原子字段整体替换 */
export const mergeGuideTextStyle = mergeTextStyle;

/** 按单来源内部顺序应用 Plot defaults；先以 typography 覆盖先前来源文字样式，再应用本来源专用字段 */
export const applyPlotDefaults = (
  base: IRPlotDefaults | undefined,
  source: IRPlotDefaults | undefined,
): IRPlotDefaults => {
  if (!hasPlotDefaultsValue(source)) return base ?? {};

  const typography = source?.typography;
  if (typography === undefined || !hasDefinedValue(typography)) return mergePlotDefaults(base, source);

  const current = base ?? {};
  const typographyDefaults = mergeGuideTextStyle(current.typography, typography);
  const axis = typographyAppliedToAxis(current.axis, typography);
  const legend = typographyAppliedToLegend(current.legend, typography);
  const specializedSource: IRPlotDefaults = {
    ...(source?.plotArea === undefined ? {} : { plotArea: source.plotArea }),
    ...(source?.axis === undefined ? {} : { axis: source.axis }),
    ...(source?.legend === undefined ? {} : { legend: source.legend }),
    ...(source?.palette === undefined ? {} : { palette: source.palette }),
  };

  return mergePlotDefaults(
    {
      ...current,
      typography: typographyDefaults,
      ...(axis === undefined ? {} : { axis }),
      ...(legend === undefined ? {} : { legend }),
    },
    specializedSource,
  );
};

const doesPlotAxisRuleMatchDimension = (dimension: string | ReadonlyArray<string>, candidate: string): boolean =>
  typeof dimension === 'string' ? dimension === candidate : dimension.includes(candidate);

/** 为一个已有 Axis dimension 按实际来源顺序重放 defaults 和匹配规则 */
export const resolvePlotAxisDefaults = (resolution: IRPlotThemeResolution, dimension: string): IRPlotDefaults => {
  let defaults: IRPlotDefaults = {};

  for (const layer of resolution.layers) {
    defaults = applyPlotDefaults(defaults, layer.defaults);

    for (const source of resolution.rules) {
      if (source.sourcePath !== layer.path) continue;
      if (!doesPlotAxisRuleMatchDimension(source.rule.select.dimension, dimension)) continue;
      defaults = mergePlotDefaults(defaults, { axis: source.rule.axis });
    }
  }

  return defaults;
};
