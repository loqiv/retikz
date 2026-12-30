import type { IRGraphicStyle } from '@retikz/core';
import { mergeGraphicStyle } from '@retikz/core';
import { isRecord } from '@retikz/foundation';

import type {
  IRPlotAxisDefaults,
  IRPlotAxisGuide,
  IRPlotAxisTickLabelBounds,
  IRPlotAxisTickLabelLayout,
  IRPlotAxisTickLabels,
  IRPlotDefaults,
  IRPlotThemeResolution,
  IRPlotTypographyDefaults,
} from '../../schemas';
import { AxisTickLabelOverflow } from '../../schemas';

/** 合并图形不透明度；当任一侧为因子对象时复用 Core `mergeGraphicStyle` 按因子继承，双标量保持标量形态 */
export const mergeOpacityValue = (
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

/** 根据覆盖层的 orientation / rotate 显式配置，清除基线中会被取代的互斥旋转字段 */
export const stripConflictingAxisTextRotation = <TBase extends { orientation?: unknown; rotate?: unknown }>(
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

type TickLabelLayoutValue = IRPlotAxisTickLabels['layout'];
type TickLabelBoundsValue = IRPlotAxisTickLabelLayout['bounds'];

const pickDefinedBounds = (value: IRPlotAxisTickLabelBounds): IRPlotAxisTickLabelBounds => ({
  ...(value.overflow !== undefined ? { overflow: value.overflow } : {}),
  ...(value.tolerance !== undefined ? { tolerance: value.tolerance } : {}),
});

/** 严格结合律合并 `tickLabels.layout.bounds`；空对象纯无操作，由 `false` / `'auto'` 切入非空对象时物化默认兄弟键 */
const mergeTickLabelBoundsValue = (
  base: TickLabelBoundsValue,
  override: TickLabelBoundsValue,
): TickLabelBoundsValue => {
  if (override === undefined || !hasDefinedValue(override)) return base;
  if (override === false || override === 'auto') return override;

  const definedOverride = pickDefinedBounds(override);
  if (base === false || base === 'auto') {
    return {
      overflow: definedOverride.overflow ?? AxisTickLabelOverflow.Flush,
      tolerance: definedOverride.tolerance ?? 1,
    };
  }
  if (base !== undefined) {
    return { ...pickDefinedBounds(base), ...definedOverride };
  }
  return definedOverride;
};

/** 严格结合律合并 `tickLabels.layout`；空对象纯无操作，由 `false` / `'auto'` 切入非空对象时物化兄弟重置键 */
export const mergeTickLabelLayoutValue = (
  base: TickLabelLayoutValue,
  override: TickLabelLayoutValue,
): TickLabelLayoutValue => {
  if (override === undefined || !hasDefinedValue(override)) return base;
  if (override === false || override === 'auto') return override;

  const hasAvoid = override.avoid !== undefined && hasDefinedValue(override.avoid);
  const hasBounds = override.bounds !== undefined && hasDefinedValue(override.bounds);

  if (base === false || base === 'auto') {
    return {
      avoid: hasAvoid ? override.avoid : 'auto',
      bounds: hasBounds ? mergeTickLabelBoundsValue('auto', override.bounds) : 'auto',
    };
  }

  if (base !== undefined) {
    const merged: IRPlotAxisTickLabelLayout = {};
    const baseAvoid = base.avoid !== undefined && hasDefinedValue(base.avoid) ? base.avoid : undefined;
    const baseBounds = mergeTickLabelBoundsValue(undefined, base.bounds);
    const nextAvoid = hasAvoid ? override.avoid : baseAvoid;
    const nextBounds = hasBounds ? mergeTickLabelBoundsValue(baseBounds, override.bounds) : baseBounds;
    if (nextAvoid !== undefined) merged.avoid = nextAvoid;
    if (nextBounds !== undefined) merged.bounds = nextBounds;
    return merged;
  }

  const next: IRPlotAxisTickLabelLayout = {};
  if (hasAvoid) next.avoid = override.avoid;
  if (hasBounds) {
    const nextBounds = mergeTickLabelBoundsValue(undefined, override.bounds);
    if (nextBounds !== undefined) next.bounds = nextBounds;
  }
  return next;
};

/** 合并两个正式 Source 值；`opacity` 存在因子对象时复用 Core `mergeGraphicStyle` 按因子合并，`tickLabels.layout` 仅在 `tickLabels` 作用域内遵循严格结合律重置合并，数组、标量、`false`、`null`、`textOverflow`、`shape` 及不同判别值对象整体替换，空对象与空 `font` 不覆盖 */
const mergeSourceValue = (base: unknown, override: unknown, field: string | undefined = undefined): unknown => {
  if (override === undefined || !hasDefinedValue(override, field)) return base;
  if (field === 'opacity' && (isRecord(base) || isRecord(override))) {
    return mergeOpacityValue(base as IRGraphicStyle['opacity'], override as IRGraphicStyle['opacity']);
  }
  if (field === 'textOverflow' || field === 'shape') return override;
  if (field === 'tickLabels' && base === false && isRecord(override)) {
    const enabled = mergeSourceValue({}, override, 'tickLabels') as Record<string, unknown>;
    return {
      ...enabled,
      layout: mergeTickLabelLayoutValue('auto', override.layout as TickLabelLayoutValue),
    };
  }
  if (!isRecord(override)) return override;
  if (!isRecord(base)) return mergeSourceValue({}, override, field);

  const baseDiscriminator = discriminatorOf(base);
  const overrideDiscriminator = discriminatorOf(override);
  if (
    baseDiscriminator !== undefined &&
    overrideDiscriminator !== undefined &&
    baseDiscriminator !== overrideDiscriminator
  ) {
    return mergeSourceValue({}, override, field);
  }

  const merged: Record<string, unknown> = { ...base };

  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    const next =
      field === 'tickLabels' && key === 'layout'
        ? mergeTickLabelLayoutValue(merged[key] as TickLabelLayoutValue, value as TickLabelLayoutValue)
        : mergeSourceValue(merged[key], value, key);
    if (next !== undefined) merged[key] = next;
  }

  if (field === 'tickLabels' || field === 'title') {
    return stripConflictingAxisTextRotation(merged, override);
  }

  return merged;
};

/** 合并 `axis.tickLabels`（含 `false` 重启用物化 `layout` 重置、字体继承与互斥旋转清理） */
export const mergeAxisTickLabelConfig = (
  base: IRPlotAxisDefaults['tickLabels'] | undefined,
  override: IRPlotAxisGuide['tickLabels'],
): IRPlotAxisGuide['tickLabels'] => {
  const canonicalBase = base === false || base === undefined ? base : mergeSourceValue({}, base, 'tickLabels');
  return mergeSourceValue(canonicalBase, override, 'tickLabels') as IRPlotAxisGuide['tickLabels'];
};

/** 合并 guide 文本样式；`font` 逐字段继承合并，`textOverflow` 作为原子字段整体替换 */
export const mergeGuideTextStyle = <T extends object>(base: T | undefined, override: object | undefined): T =>
  (mergeSourceValue(base ?? {}, override) ?? {}) as T;

const typographyAppliedToAxis = (
  axis: IRPlotAxisDefaults | undefined,
  typography: IRPlotTypographyDefaults,
): IRPlotAxisDefaults | undefined => {
  if (axis === undefined) return undefined;

  const result: IRPlotAxisDefaults = { ...axis };
  if (axis.tickLabels !== undefined && axis.tickLabels !== false) {
    result.tickLabels = mergeGuideTextStyle(axis.tickLabels, typography);
  }

  if (axis.title !== undefined && axis.title !== false) {
    result.title = mergeGuideTextStyle(axis.title, typography);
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
    ...(legend.title === undefined ? {} : { title: mergeGuideTextStyle(legend.title, typography) }),
    ...(legend.label === undefined ? {} : { label: mergeGuideTextStyle(legend.label, typography) }),
  };
};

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
): IRPlotDefaults => mergeSourceValue(mergeSourceValue({}, base), override) ?? {};

/** 按单来源内部顺序应用 Plot defaults；先以 typography 覆盖先前来源文字样式，再应用本来源专用字段 */
export const applyPlotDefaults = (
  base: IRPlotDefaults | undefined,
  source: IRPlotDefaults | undefined,
): IRPlotDefaults => {
  if (source === undefined || !hasDefinedValue(source)) return mergePlotDefaults(base, undefined);

  const typography = source.typography;
  if (typography === undefined || !hasDefinedValue(typography)) return mergePlotDefaults(base, source);

  const current = base ?? {};
  const typographyDefaults = mergeGuideTextStyle(current.typography, typography);
  const axis = typographyAppliedToAxis(current.axis, typography);
  const legend = typographyAppliedToLegend(current.legend, typography);
  const specializedSource: IRPlotDefaults = {
    ...(source.plotArea === undefined ? {} : { plotArea: source.plotArea }),
    ...(source.axis === undefined ? {} : { axis: source.axis }),
    ...(source.legend === undefined ? {} : { legend: source.legend }),
    ...(source.palette === undefined ? {} : { palette: source.palette }),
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

/** 为一个已有 Axis dimension 按实际来源顺序重放 defaults 和匹配规则 */
export const resolvePlotAxisDefaults = (resolution: IRPlotThemeResolution, dimension: string): IRPlotDefaults => {
  let defaults: IRPlotDefaults = {};

  for (const layer of resolution.layers) {
    defaults = applyPlotDefaults(defaults, layer.defaults);

    for (const source of resolution.rules) {
      if (source.sourcePath !== layer.path) continue;
      const ruleDimension = source.rule.select.dimension;
      if (typeof ruleDimension === 'string' ? ruleDimension !== dimension : !ruleDimension.includes(dimension))
        continue;
      defaults = mergePlotDefaults(defaults, { axis: source.rule.axis });
    }
  }

  return defaults;
};
