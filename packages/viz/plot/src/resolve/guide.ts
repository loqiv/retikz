import type { CssColorValue } from '@retikz/core';
import { coerceTimestamp, FieldMeasurementType } from '@retikz/data';
import type { IRDataScalarValue } from '@retikz/data';
import type { NumericRange } from '@retikz/math';
import { DEFAULT_EPSILON } from '@retikz/math';

import type { ChannelScaleDescriptor, PositionScale, TickSet } from '../contract';
import { RetikzPlotError, RetikzPlotErrorCode } from '../error';
import { defaultOriginAxisTickSideOf } from '../geometry';
import { AxisPlacementKind, AxisTickDensityKind, GuideTickTimeUnit, isValidCssColor } from '../schemas';
import type { IRPlotAxisGuide, IRPlotGuideTickLabelFormat, IRPlotGuideTickSource, IRPlotMark } from '../schemas';
import { createScalarFormatter } from '../shared';

/** 将 guide 维度映射为坐标角色（polar 将 x/y 分别映射为 angular/radial 以防止同角色重复轴） */
export type AxisRoleOf = (dimension: string) => string;

/** 格式化坐标轴放置位置的唯一键，用于检测同位置重复声明；offset 仅作几何位移，不参与唯一性判定 */
const formatAxisPlacementKey = (guide: IRPlotAxisGuide, roleOf: AxisRoleOf = dimension => dimension): string => {
  const role = roleOf(guide.dimension);
  const placement = guide.placement;
  if (placement === undefined || placement.kind === AxisPlacementKind.Auto) return `${role}:auto`;
  switch (placement.kind) {
    case AxisPlacementKind.Side:
      return `${role}:side:${placement.side}`;
    case AxisPlacementKind.Origin:
      return `${role}:origin:${String(placement.origin ?? 0)}:${placement.tickSide ?? defaultOriginAxisTickSideOf(role)}`;
    default:
      return `${role}:edge:${placement.edge}`;
  }
};

/** 校验同一坐标角色与放置位置上至多只声明一根坐标轴（按 `formatAxisPlacementKey` 判重），重复时抛出 `RetikzPlotError` */
export const assertUniqueAxisPlacement = (
  guides: ReadonlyArray<IRPlotAxisGuide>,
  roleOf: AxisRoleOf = dimension => dimension,
): void => {
  const seen = new Set<string>();

  for (const guide of guides) {
    const key = formatAxisPlacementKey(guide, roleOf);
    if (seen.has(key)) {
      throw new RetikzPlotError(
        `plot: duplicate axis for placement "${key}"; one axis per coordinate role and placement`,
        {
          code: RetikzPlotErrorCode.GuideInvalid,
          details: { received: key },
        },
      );
    }

    seen.add(key);
  }
};

/** 确定 opacity 图例的继承颜色：汇总同一图元的 paint 通道值域与静态 paint 属性 */
export const resolveOpacityLegendColor = (
  descriptors: ReadonlyArray<ChannelScaleDescriptor>,
  mark: IRPlotMark,
  defaultColor: CssColorValue,
): CssColorValue => {
  const colors = new Set<CssColorValue>();
  for (const channel of ['color', 'fill', 'stroke'] as const) {
    const paintDescriptor = descriptors.find(descriptor => descriptor.channel === channel);
    if (paintDescriptor !== undefined) {
      const range = 'colorScale' in paintDescriptor ? paintDescriptor.colorScale.range : paintDescriptor.range;
      for (const paint of range) {
        if (paint === 'none') continue;
        colors.add(isValidCssColor(paint) ? paint : 'currentColor');
      }
    } else {
      const staticPaint = mark.properties?.[channel];
      if (staticPaint !== undefined && staticPaint !== 'none') {
        colors.add(isValidCssColor(staticPaint) ? staticPaint : 'currentColor');
      }
    }
  }
  return colors.size === 0 ? defaultColor : colors.size === 1 ? [...colors][0] : 'currentColor';
};

/** 坐标轴网格启用且以对象配置时可用的字段 */
export type AxisGridConfig = Exclude<NonNullable<IRPlotAxisGuide['grid']>, boolean>;

const MAX_INTERVAL_TICKS = 10_000;

type GuideTickVisibilitySource = Pick<NonNullable<IRPlotAxisGuide['ticks']>, 'density'>;

const parseExplicitTick = (scale: PositionScale, value: string | number): IRDataScalarValue => {
  if (scale.tickKind === FieldMeasurementType.Categorical) return value;
  if (scale.tickKind === FieldMeasurementType.Temporal) {
    const stamp = coerceTimestamp(value);
    if (stamp === undefined) {
      throw new RetikzPlotError(
        `plot: temporal guide tick value must be an epoch millisecond or ISO-like string (got "${value}")`,
      );
    }

    return stamp;
  }

  if (scale.tickKind === undefined) return value;
  if (typeof value !== 'number') {
    throw new RetikzPlotError(`plot: continuous guide tick value must be a number (got "${value}")`);
  }

  return value;
};

const createLabelFormatter = (
  scale: PositionScale,
  format: string | undefined,
): ((value: IRDataScalarValue, fallback: string) => string) => {
  if (format === undefined || scale.tickKind === undefined || scale.tickKind === FieldMeasurementType.Categorical) {
    return (_value, fallback) => fallback;
  }

  try {
    const formatter = createScalarFormatter(format, scale.tickKind === FieldMeasurementType.Temporal);
    return value => formatter(Number(value));
  } catch (cause) {
    throw new RetikzPlotError(`plot: invalid guide tick label format "${format}"`, { cause });
  }
};

const requireIntervalDomain = (scale: PositionScale): NumericRange => {
  const domain = scale.domain();
  const start = Number(domain[0]);
  const end = Number(domain[domain.length - 1]);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    throw new RetikzPlotError('plot: fixed guide tick interval requires a finite scale domain');
  }

  return start <= end ? [start, end] : [end, start];
};

const calculateNumberIntervalTicks = (
  scale: PositionScale,
  step: number,
  anchor: number | undefined,
): Array<number> => {
  if (scale.tickKind !== FieldMeasurementType.Continuous) {
    throw new RetikzPlotError(
      `plot: continuous guide tick interval requires a continuous scale (got "${scale.tickKind ?? 'unknown'}")`,
    );
  }

  const [lo, hi] = requireIntervalDomain(scale);
  const base = anchor ?? lo;
  const values: Array<number> = [];
  const first = base + Math.ceil((lo - base) / step) * step;
  const epsilon = Math.abs(step) * DEFAULT_EPSILON;

  for (let index = 0; ; index++) {
    const raw = first + index * step;
    if (raw > hi + epsilon) break;
    const rounded = Number(raw.toPrecision(15));
    const value = Math.abs(rounded - raw) <= epsilon ? rounded : raw;
    if (values.length >= MAX_INTERVAL_TICKS) {
      throw new RetikzPlotError(`plot: guide tick interval generated more than ${MAX_INTERVAL_TICKS} candidate ticks`);
    }

    if (values.length > 0 && value === values[values.length - 1]) {
      throw new RetikzPlotError('plot: guide tick interval step is too small to make numeric progress');
    }

    values.push(value);
  }

  return values;
};

const TIME_UNIT_MS: Record<'millisecond' | 'second' | 'minute' | 'hour' | 'day' | 'week', number> = {
  [GuideTickTimeUnit.Millisecond]: 1,
  [GuideTickTimeUnit.Second]: 1000,
  [GuideTickTimeUnit.Minute]: 60_000,
  [GuideTickTimeUnit.Hour]: 3_600_000,
  [GuideTickTimeUnit.Day]: 86_400_000,
  [GuideTickTimeUnit.Week]: 604_800_000,
};

const CALENDAR_UNIT_MONTHS = {
  [GuideTickTimeUnit.Month]: 1,
  [GuideTickTimeUnit.Quarter]: 3,
  [GuideTickTimeUnit.Year]: 12,
} as const satisfies Record<Exclude<GuideTickTimeUnit, keyof typeof TIME_UNIT_MS>, number>;

const daysInUtcMonth = (year: number, month: number): number => {
  const probe = new Date(0);
  probe.setUTCFullYear(year, month + 1, 0);
  return probe.getUTCDate();
};

const addUtcMonthsFromAnchor = (anchorDate: Date, totalMonths: number): number => {
  const zeroBasedMonth = anchorDate.getUTCFullYear() * 12 + anchorDate.getUTCMonth() + totalMonths;
  const targetYear = Math.floor(zeroBasedMonth / 12);
  const targetMonth = zeroBasedMonth - targetYear * 12;
  const clampedDay = Math.min(anchorDate.getUTCDate(), daysInUtcMonth(targetYear, targetMonth));
  const result = new Date(0);
  result.setUTCFullYear(targetYear, targetMonth, clampedDay);
  result.setUTCHours(
    anchorDate.getUTCHours(),
    anchorDate.getUTCMinutes(),
    anchorDate.getUTCSeconds(),
    anchorDate.getUTCMilliseconds(),
  );
  return result.getTime();
};

const calculateTimeIntervalTicks = (
  scale: PositionScale,
  unit: GuideTickTimeUnit,
  step: number,
  anchor: string | number | undefined,
): Array<number> => {
  if (scale.tickKind !== FieldMeasurementType.Temporal) {
    throw new RetikzPlotError(
      `plot: temporal guide tick interval requires a temporal scale (got "${scale.tickKind ?? 'unknown'}")`,
    );
  }

  const [lo, hi] = requireIntervalDomain(scale);
  const anchorStamp = anchor === undefined ? lo : coerceTimestamp(anchor);
  if (anchorStamp === undefined) {
    throw new RetikzPlotError(
      `plot: time guide tick interval anchor must be an epoch millisecond or ISO-like string (got "${anchor}")`,
    );
  }

  const values: Array<number> = [];

  if (unit in TIME_UNIT_MS) {
    const unitMs = TIME_UNIT_MS[unit as keyof typeof TIME_UNIT_MS] * step;
    if (!Number.isFinite(unitMs) || unitMs <= 0) {
      throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
    }

    let stepIndex = Math.ceil((lo - anchorStamp) / unitMs);
    if (!Number.isFinite(stepIndex)) {
      throw new RetikzPlotError('plot: guide tick interval step cannot advance from the given anchor');
    }
    while (Number.isFinite(anchorStamp + (stepIndex - 1) * unitMs) && anchorStamp + (stepIndex - 1) * unitMs >= lo) {
      const prev = stepIndex - 1;
      if (prev === stepIndex) {
        throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
      }
      stepIndex = prev;
    }
    while (Number.isFinite(anchorStamp + stepIndex * unitMs) && anchorStamp + stepIndex * unitMs < lo) {
      const next = stepIndex + 1;
      if (next === stepIndex) {
        throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
      }
      stepIndex = next;
    }

    for (;;) {
      const value = anchorStamp + stepIndex * unitMs;
      if (!Number.isFinite(value) || value > hi) break;
      if (values.length >= MAX_INTERVAL_TICKS) {
        throw new RetikzPlotError(
          `plot: guide tick interval generated more than ${MAX_INTERVAL_TICKS} candidate ticks`,
        );
      }
      if (values.length > 0 && value === values[values.length - 1]) {
        throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
      }
      if (value >= lo) values.push(value);
      const nextIndex = stepIndex + 1;
      if (nextIndex === stepIndex) {
        throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
      }
      stepIndex = nextIndex;
    }

    return values;
  }

  const anchorDate = new Date(anchorStamp);
  const loDate = new Date(lo);
  const monthStep = CALENDAR_UNIT_MONTHS[unit as keyof typeof CALENDAR_UNIT_MONTHS] * step;
  if (!Number.isFinite(monthStep) || monthStep <= 0) {
    throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
  }
  const monthSpan =
    (loDate.getUTCFullYear() - anchorDate.getUTCFullYear()) * 12 + (loDate.getUTCMonth() - anchorDate.getUTCMonth());
  let stepIndex = Math.floor(monthSpan / monthStep);

  for (;;) {
    const prevIndex = stepIndex - 1;
    if (prevIndex === stepIndex) break;
    const prevValue = addUtcMonthsFromAnchor(anchorDate, prevIndex * monthStep);
    if (!Number.isFinite(prevValue) || prevValue < lo) break;
    stepIndex = prevIndex;
  }
  for (;;) {
    const currentValue = addUtcMonthsFromAnchor(anchorDate, stepIndex * monthStep);
    if (!Number.isFinite(currentValue) || currentValue >= lo) break;
    const nextIndex = stepIndex + 1;
    if (nextIndex === stepIndex) break;
    stepIndex = nextIndex;
  }

  for (;;) {
    const value = addUtcMonthsFromAnchor(anchorDate, stepIndex * monthStep);
    if (!Number.isFinite(value) || value > hi) break;
    if (values.length >= MAX_INTERVAL_TICKS) {
      throw new RetikzPlotError(`plot: guide tick interval generated more than ${MAX_INTERVAL_TICKS} candidate ticks`);
    }
    if (values.length > 0 && value === values[values.length - 1]) {
      throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
    }
    if (value >= lo) values.push(value);
    const nextIndex = stepIndex + 1;
    if (nextIndex === stepIndex) {
      throw new RetikzPlotError('plot: guide tick interval step is too small to make time progress');
    }
    stepIndex = nextIndex;
  }

  return values;
};

const calculateCategoryIntervalTicks = (
  scale: PositionScale,
  step: number,
  offset: number | undefined,
): Array<string | number> => {
  if (scale.tickKind !== FieldMeasurementType.Categorical) {
    throw new RetikzPlotError(
      `plot: categorical guide tick interval requires a categorical scale (got "${scale.tickKind ?? 'unknown'}")`,
    );
  }

  const values = scale
    .domain()
    .filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
    .filter((_, index) => index >= (offset ?? 0) && (index - (offset ?? 0)) % step === 0);
  if (values.length > MAX_INTERVAL_TICKS) {
    throw new RetikzPlotError(`plot: guide tick interval generated more than ${MAX_INTERVAL_TICKS} candidate ticks`);
  }

  return values;
};

const calculateIntervalTicks = (
  scale: PositionScale,
  source: NonNullable<IRPlotGuideTickSource['interval']>,
): Array<IRDataScalarValue> => {
  switch (source.kind) {
    case FieldMeasurementType.Continuous:
      return calculateNumberIntervalTicks(scale, source.step, source.anchor);
    case FieldMeasurementType.Temporal:
      return calculateTimeIntervalTicks(scale, source.unit, source.step ?? 1, source.anchor);
    default:
      return calculateCategoryIntervalTicks(scale, source.step, source.offset);
  }
};

/** 解析 axis guide 使用的刻度值与标签；优先消费显式 ticks.values，否则委托 PositionScale.ticks 并按 tickKind 格式化 */
export const resolveGuideTicks = (
  scale: PositionScale,
  source?: IRPlotGuideTickSource,
  labelFormat?: IRPlotGuideTickLabelFormat,
): TickSet => {
  const format = createLabelFormatter(scale, labelFormat?.format);

  if (source?.values !== undefined) {
    const values = source.values.map(value => parseExplicitTick(scale, value));
    const labels = values.map((value, index) => format(value, String(source.values?.[index] ?? value)));

    return { values, labels };
  }

  if (source?.interval !== undefined) {
    const values = calculateIntervalTicks(scale, source.interval);
    return {
      values,
      labels: values.map(value => format(value, String(value))),
    };
  }

  const ticks = scale.ticks(source?.count);
  if (labelFormat?.format === undefined) return ticks;

  return {
    values: ticks.values,
    labels: ticks.values.map((value, index) => format(value, ticks.labels[index])),
  };
};

const pickSampleIndices = (indices: ReadonlyArray<number>, maxCount: number, preserveEnds: boolean): Array<number> => {
  if (indices.length <= maxCount) return [...indices];
  if (maxCount === 1) return [indices[0]];
  if (!preserveEnds) {
    const step = Math.ceil(indices.length / maxCount);
    return indices.filter((_, index) => index % step === 0).slice(0, maxCount);
  }

  const picked = new Set<number>([indices[0], indices[indices.length - 1]]);
  const slots = maxCount - 1;

  for (let slot = 1; slot < slots; slot += 1) {
    picked.add(indices[Math.round((slot * (indices.length - 1)) / slots)]);
  }

  return [...picked].sort((a, b) => a - b).slice(0, maxCount);
};

/** 按 density 把候选 tick set 抽样成 visible tick set */
export const sampleVisibleGuideTicks = (
  ticks: TickSet,
  source: GuideTickVisibilitySource | undefined,
  coordinate: (value: IRDataScalarValue) => number,
): TickSet => {
  const density = source?.density;
  if (density === undefined || density.kind === AxisTickDensityKind.All || ticks.values.length <= 1) return ticks;

  const preserveEnds = density.preserveEnds ?? true;
  let indices = ticks.values.map((_, index) => index);
  if (density.minGap !== undefined) {
    const kept: Array<number> = [];

    for (const index of indices) {
      if (kept.length === 0) {
        kept.push(index);
        continue;
      }

      const previous = coordinate(ticks.values[kept[kept.length - 1]]);
      const current = coordinate(ticks.values[index]);
      if (!Number.isFinite(previous) || !Number.isFinite(current) || Math.abs(current - previous) >= density.minGap) {
        kept.push(index);
      }
    }

    if (preserveEnds && kept[kept.length - 1] !== indices[indices.length - 1]) kept.push(indices[indices.length - 1]);
    indices = kept;
  }

  if (density.maxCount !== undefined) {
    indices = pickSampleIndices(indices, density.maxCount, preserveEnds);
  }

  return {
    values: indices.map(index => ticks.values[index]),
    labels: indices.map(index => ticks.labels[index]),
  };
};
