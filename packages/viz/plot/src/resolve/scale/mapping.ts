import type { CssColorValue } from '@retikz/core';
import {
  BuiltinDataScale,
  coerceTimestamp,
  FieldMeasurementType,
  inferCategoryDomain,
  isBuiltinBinnedDataScale,
  isBuiltinDataScale,
  isBuiltinGradientDataScale,
  resolveScale,
} from '@retikz/data';
import type { IRDataScaleOperation, IRDataScalarValue, ScaleDefinition, ScaleResolution } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import type { NumericRange } from '@retikz/math';
import { scaleUtc as d3ScaleUtc, tickFormat as d3TickFormat } from 'd3-scale';

import { PositionScaleContinuity } from '../../contract';
import type { ColorScale, PositionScale, PositionScaleDescriptor } from '../../contract';
import { RetikzPlotError } from '../../error';
import { DEFAULT_PLOT_COLORS } from '../../providers';
import type { IRPlotScale, IRPlotScaleOperation } from '../../schemas';
import { isValidCssColor } from '../../schemas';
import { LegendForm } from '../../shared';
import { formatHexColor, sampleSchemeColors } from './color';
import type { ChannelScaleMappingContext, ChannelScaleResolveContext, DomainPaddingScale } from './types';

const positionScaleRebuilders = new WeakMap<PositionScale, (nextRange: NumericRange) => PositionScale>();

/** 判断比例尺操作是否为内置比例尺类型 */
export const isBuiltinScaleOperation = (operation: IRPlotScaleOperation): operation is IRPlotScale =>
  isBuiltinDataScale(operation.type);

/** 判断比例尺操作的类型是否满足给定内置映射族守卫，并将操作对象窄化至对应内置分支 */
export const isScaleOperationOf = <TType extends BuiltinDataScale>(
  operation: IRPlotScaleOperation,
  guard: (type: string) => type is TType,
): operation is Extract<IRPlotScale, { type: TType }> => guard(operation.type);

/** 绑定位置比例尺的内部不可变范围重建器，避免在公开 `PositionScale` 实例上暴露内部方法 */
export const registerPositionScaleRebuilder = (
  scale: PositionScale,
  rebuild: (nextRange: NumericRange) => PositionScale,
): PositionScale => {
  positionScaleRebuilders.set(scale, rebuild);
  return scale;
};

/** 基于内部注册的重建器按新逻辑范围派生不可变位置比例尺，绝不原地修改旧实例 */
export const rebuildPositionScale = (scale: PositionScale, nextRange: NumericRange): PositionScale => {
  const rebuild = positionScaleRebuilders.get(scale);
  if (rebuild === undefined) {
    throw new RetikzPlotError('plot: position scale does not support internal range rebuilding');
  }
  return rebuild(nextRange);
};

/** 按 `reverse` 开关定向二元数值范围；`reverse === true` 时返回 `[end, start]`，否则返回 `[start, end]` */
export const orientNumericRange = (range: NumericRange, reverse: boolean | undefined): NumericRange =>
  reverse === true ? [range[1], range[0]] : [range[0], range[1]];

/** 组装交给 Data 的比例尺数学操作配置，不包含宿主名称和布局选项 */
export const buildDataScaleOperation = (operation: IRPlotScaleOperation): IRDataScaleOperation => {
  if (!isScaleOperationOf(operation, isBuiltinDataScale))
    return {
      kind: operation.type,
      domain: operation.domain,
      range: operation.range,
      ...(operation.reverse === undefined ? {} : { reverse: operation.reverse }),
      params: operation.params,
    };
  const params: JsonObject = {};
  if ('nice' in operation && operation.nice !== undefined) params.nice = operation.nice;
  if ('clamp' in operation && operation.clamp !== undefined) params.clamp = operation.clamp;
  if ('base' in operation && operation.base !== undefined) params.base = operation.base;
  if ('exponent' in operation && operation.exponent !== undefined) params.exponent = operation.exponent;
  if ('constant' in operation && operation.constant !== undefined) params.constant = operation.constant;
  if ('count' in operation && operation.count !== undefined) params.count = operation.count;
  if (isScaleOperationOf(operation, isBuiltinGradientDataScale) && operation.scheme !== undefined)
    params.scheme = operation.scheme;
  if ('breakpoints' in operation) params.breakpoints = operation.breakpoints;
  if (operation.type === 'ordinal') {
    params.unknown = 'extend';
    if (operation.rangeIndex !== undefined) Object.assign(params, operation.rangeIndex);
  }
  if (operation.type === 'band') {
    params.paddingInner = operation.paddingInner ?? 0.1;
    params.paddingOuter = operation.paddingOuter ?? operation.paddingInner ?? 0.1;
    if (operation.align !== undefined) params.align = operation.align;
  }
  if (operation.type === 'point') {
    params.padding = operation.padding ?? 0.5;
    if (operation.align !== undefined) params.align = operation.align;
  }
  return {
    kind: operation.type,
    domain: 'domain' in operation ? operation.domain : undefined,
    range: 'range' in operation ? operation.range : undefined,
    ...(operation.reverse === undefined ? {} : { reverse: operation.reverse }),
    params,
  };
};

/** 将宿主配置交给 Data；属性通道在消费时校验输出 */
export const resolveAttributeMapping = (
  operation: IRPlotScaleOperation,
  context: ChannelScaleMappingContext,
  registry: ReadonlyMap<string, ScaleDefinition>,
): ScaleResolution => {
  const definition = registry.get(operation.type);
  if (definition === undefined) throw new RetikzPlotError(`unknown scale type "${operation.type}"`);
  if (!definition.isFieldCompatible(context.fieldType))
    throw new RetikzPlotError(`scale "${operation.name}" is incompatible with ${context.fieldType ?? 'untyped'} field`);
  try {
    return resolveScale(buildDataScaleOperation(operation), context, registry);
  } catch (cause) {
    throw new RetikzPlotError(`scale "${operation.name}" failed to resolve`, { cause });
  }
};

/** 将数据视图中的未知单元值解析为可映射标量，非标量回退为 null */
export const parseScaleScalar = (value: unknown): IRDataScalarValue =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null;

/** 将独立数学映射投影为不可变位置比例尺；通过内部 `rebuildPositionScale` 接收逻辑布局范围并保持 `reverse` 方向，返回全新实例而不修改当前实例 */
export const createPositionScale = (
  initial: ScaleResolution,
  type: string,
  descriptor: PositionScaleDescriptor,
  reverse?: boolean,
): PositionScale => {
  const [rangeStart, rangeEnd] = initial.range;
  if (typeof rangeStart !== 'number' || typeof rangeEnd !== 'number') {
    throw new RetikzPlotError(`position scale "${type}" requires a numeric range`);
  }
  const rebuild = initial.rebuild;
  if (rebuild === undefined) {
    throw new RetikzPlotError(`position scale "${type}" requires independent range rebuilding`);
  }
  const bandwidth = initial.bandwidth ?? 0;
  const step = initial.step ?? 0;
  const continuity = descriptor.continuity;
  const tickKind =
    descriptor.tickKind ??
    (descriptor.continuity === PositionScaleContinuity.Discrete
      ? FieldMeasurementType.Categorical
      : FieldMeasurementType.Continuous);

  const scale: PositionScale = {
    map: value => {
      const result = initial.map(parseScaleScalar(value));
      if (result === undefined) return NaN;
      if (typeof result !== 'number' || !Number.isFinite(result))
        throw new RetikzPlotError(`position scale "${type}" must produce finite numbers`);
      return result;
    },
    domain: initial.domain,
    range: [rangeStart, rangeEnd] as const,
    bandwidth,
    step,
    continuity,
    tickKind,
    ticks: count => {
      if (descriptor.continuity === PositionScaleContinuity.Discrete)
        return { values: [...initial.domain], labels: initial.domain.map(String) };
      if (initial.ticks === undefined) throw new RetikzPlotError(`scale "${type}" does not provide ticks`);
      const values = [...initial.ticks(count)];
      const [low, high] = initial.domain.map(Number);
      const timeFormatter =
        descriptor.tickKind === FieldMeasurementType.Temporal
          ? d3ScaleUtc().domain([low, high]).tickFormat(count)
          : undefined;
      const format =
        timeFormatter !== undefined
          ? (value: number) => timeFormatter(new Date(value))
          : d3TickFormat(low, high, count ?? 5);
      return { values, labels: values.map(value => format(value)) };
    },
  };

  return registerPositionScaleRebuilder(scale, nextRange =>
    createPositionScale(rebuild({ range: orientNumericRange(nextRange, reverse) }), type, descriptor, reverse),
  );
};

/** 为位置角色建立唯一的 Data 数学映射 */
export const resolvePositionMapping = (
  operation: IRPlotScaleOperation,
  values: ReadonlyArray<unknown>,
  range: NumericRange,
  registry: ReadonlyMap<string, ScaleDefinition>,
): ScaleResolution => {
  const mathematical = buildDataScaleOperation(operation);
  const builtin = isBuiltinDataScale(operation.type);
  if (
    (operation.type === BuiltinDataScale.Band || operation.type === BuiltinDataScale.Point) &&
    mathematical.domain === undefined
  )
    mathematical.domain = inferCategoryDomain([...values]);
  const mappedValues =
    builtin && mathematical.domain !== undefined
      ? []
      : values.map(value =>
          operation.type === BuiltinDataScale.Time ? (coerceTimestamp(value) ?? null) : parseScaleScalar(value),
        );
  try {
    return resolveScale(
      mathematical,
      {
        values: mappedValues,
        defaultRange: [...range],
      },
      registry,
    );
  } catch (cause) {
    throw new RetikzPlotError(`position scale "${operation.name}" failed to resolve`, { cause });
  }
};

/** 读取自动留白需要的数学能力；`createScale` 接收生效范围，其返回的不可变 `PositionScale` 通过内部 `rebuildPositionScale` 接收逻辑范围并保持 `reverse` */
export const createDomainPaddingScale = (
  mapping: ScaleResolution,
  name: string,
  descriptor: PositionScaleDescriptor,
  options?: { reverse?: boolean; scaleType?: string },
): DomainPaddingScale => {
  const rebuild = mapping.rebuild;
  if (rebuild === undefined) throw new RetikzPlotError(`scale "${name}" does not support mark domainPadding`);
  const normalized = rebuild({ range: [0, 1], clamp: false });
  const discrete = descriptor.continuity === PositionScaleContinuity.Discrete;
  const radial = options?.scaleType === BuiltinDataScale.Radial;
  const square = (value: number): number => Math.sign(value) * value * value;
  const normalize = (value: unknown): number => {
    const mapped = normalized.map(parseScaleScalar(value));
    return typeof mapped === 'number' ? (radial ? square(mapped) : mapped) : NaN;
  };
  if (!discrete && normalized.invert === undefined)
    throw new RetikzPlotError(`scale "${name}" requires an inverse for mark domainPadding`);
  return {
    normalize,
    parameter: radial
      ? (position, range) => (square(position) - square(range[0])) / (square(range[1]) - square(range[0]))
      : undefined,
    createScale: (padding, effectiveRange) => {
      const span = 1 / (1 - padding.lower - padding.upper);
      const invert = normalized.invert;
      const parameter = (value: number): number => (radial ? Math.sign(value) * Math.sqrt(Math.abs(value)) : value);
      const resolveInvertedBound = (target: number, fallbackRaw: unknown): number => {
        const inverted = invert?.(parameter(target));
        if (typeof inverted === 'number' && Number.isFinite(inverted)) return inverted;
        const fallback = Number(fallbackRaw);
        if (!Number.isFinite(fallback)) {
          throw new RetikzPlotError(`scale "${name}" inverse could not resolve padded domain bound`);
        }
        return fallback;
      };
      const domain: NumericRange = discrete
        ? [0, 1]
        : [
            resolveInvertedBound(-padding.lower * span, mapping.domain[0]),
            resolveInvertedBound(1 + padding.upper * span, mapping.domain[mapping.domain.length - 1]),
          ];
      const build = (next: NumericRange): ScaleResolution => {
        const start = padding.lower + (discrete ? 0 : normalize(domain[0])) / span;
        const end = padding.lower + (discrete ? 1 : normalize(domain[1])) / span;
        const nextRange: NumericRange = radial
          ? [
              parameter(square(next[0]) + (square(next[1]) - square(next[0])) * start),
              parameter(square(next[0]) + (square(next[1]) - square(next[0])) * end),
            ]
          : [next[0] + (next[1] - next[0]) * start, next[0] + (next[1] - next[0]) * end];
        const padded = rebuild({ domain: discrete ? undefined : domain, range: nextRange });
        return { ...padded, range: [...next], rebuild: changes => build(changes.range ?? next) };
      };
      return createPositionScale(build(effectiveRange), name, descriptor, options?.reverse);
    },
  };
};

/** 按颜色消费选择资源，实绘与图例从同一数学映射读取域和档位 */
export const resolveColorMapping = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  context: ChannelScaleResolveContext,
  registry: ReadonlyMap<string, ScaleDefinition>,
): ColorScale => {
  const mathematical = buildDataScaleOperation(operation);
  const builtin = isScaleOperationOf(operation, isBuiltinDataScale);
  const ordinal = operation.type === 'ordinal';
  const toNumber = context.fieldType === FieldMeasurementType.Temporal ? context.coerceTimestamp : context.toNumber;
  const inferredCategories = ordinal && mathematical.domain === undefined ? inferCategoryDomain(values) : undefined;
  const needsSamples = !builtin || (mathematical.domain === undefined && operation.type !== 'threshold');
  const samples = !needsSamples
    ? []
    : ordinal
      ? (inferredCategories ?? [])
      : values.map(toNumber).filter((value): value is number => value !== undefined);

  const interpolators = new Map<string, (fraction: number) => string>();
  if (builtin) {
    if (ordinal) {
      mathematical.domain ??= inferredCategories;
      mathematical.range ??= [...(context.defaultColors ?? DEFAULT_PLOT_COLORS)];
    } else if (
      'scheme' in operation ||
      isBuiltinGradientDataScale(operation.type) ||
      isBuiltinBinnedDataScale(operation.type)
    ) {
      const scheme =
        ('scheme' in operation ? operation.scheme : undefined) ??
        (operation.type === BuiltinDataScale.Diverging
          ? (context.defaultDivergingScheme ?? 'rdbu')
          : (context.defaultSequentialScheme ?? 'viridis'));
      if (isScaleOperationOf(operation, isBuiltinGradientDataScale)) {
        if (mathematical.range === undefined) {
          mathematical.params = { ...mathematical.params, scheme };
          interpolators.set(scheme, context.resolveColorScheme(scheme));
        }
      } else if (mathematical.range === undefined && isScaleOperationOf(operation, isBuiltinBinnedDataScale)) {
        const count =
          operation.type === BuiltinDataScale.Threshold ? operation.breakpoints.length + 1 : (operation.count ?? 5);
        mathematical.range = sampleSchemeColors(scheme, count, context.resolveColorScheme);
      }
    }
  } else if (mathematical.range === undefined) {
    const customScheme = operation.params?.scheme;
    if (typeof customScheme === 'string' && customScheme.trim().length > 0) {
      interpolators.set(customScheme, context.resolveColorScheme(customScheme));
    }
  }

  const mapping = resolveScale(
    mathematical,
    {
      values: builtin ? samples : values.map(parseScaleScalar),
      interpolators,
    },
    registry,
  );

  const isContinuousCustomColorMapping = (): boolean => {
    if (context.fieldType === FieldMeasurementType.Categorical) {
      return false;
    }
    const numericDomain = mapping.domain.filter(
      (value): value is number => typeof value === 'number' && Number.isFinite(value),
    );
    if (numericDomain.length !== mapping.domain.length || numericDomain.length < 2) return false;
    for (let index = 1; index < numericDomain.length; index += 1) {
      const midpoint = (numericDomain[index - 1] + numericDomain[index]) / 2;
      if (midpoint !== numericDomain[index - 1] && midpoint !== numericDomain[index]) {
        const probe = mapping.map(midpoint);
        return isValidCssColor(probe);
      }
    }
    return false;
  };

  const legend =
    operation.type === BuiltinDataScale.Ordinal
      ? 'categories'
      : mapping.thresholds !== undefined || isBuiltinBinnedDataScale(operation.type)
        ? 'bins'
        : !builtin
          ? isContinuousCustomColorMapping()
            ? 'continuous'
            : 'categories'
          : mapping.ticks !== undefined ||
              isBuiltinGradientDataScale(operation.type) ||
              context.fieldType === FieldMeasurementType.Continuous ||
              context.fieldType === FieldMeasurementType.Temporal
            ? 'continuous'
            : 'categories';

  if (mapping.range.length === 0) {
    throw new RetikzPlotError(`scale "${operation.name}" is not a color scale`);
  }

  const validRangeColors = new Set<string>();
  const rangeColors: Array<CssColorValue> = [];
  for (const value of mapping.range) {
    if (!isValidCssColor(value)) throw new RetikzPlotError(`scale "${operation.name}" is not a color scale`);
    validRangeColors.add(value);
    rangeColors.push(value);
  }
  const thresholds = mapping.thresholds;
  const categories = legend === 'categories';
  const convert = (value: IRDataScalarValue | undefined): CssColorValue | undefined => {
    if (value === undefined) return undefined;
    const mapped = mapping.map(value);
    if (mapped === undefined) return undefined;
    if (typeof mapped !== 'string' || (!validRangeColors.has(mapped) && !isValidCssColor(mapped)))
      throw new RetikzPlotError(`scale "${operation.name}" is not a color scale`);
    return (
      isBuiltinGradientDataScale(operation.type) && /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(mapped)
        ? formatHexColor(mapped)
        : mapped
    ) as CssColorValue;
  };
  return {
    map: value => convert(builtin && !ordinal ? toNumber(value) : parseScaleScalar(value)),
    legendForm: legend === 'continuous' ? LegendForm.Ramp : LegendForm.Swatch,
    domain: legend === 'bins' ? [] : mapping.domain,
    range: !categories ? rangeColors : mapping.domain.map(value => convert(value) ?? rangeColors[0]),
    thresholds: thresholds === undefined ? undefined : [...thresholds],
    scaleType: operation.type,
  };
};
