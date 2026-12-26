import { CssColorSchema } from '@retikz/core';
import { coerceTimestamp, FieldMeasurementType, inferCategoryDomain, resolveScale } from '@retikz/data';
import type { IRDataScaleOperation, IRDataScalarValue, ScaleResolution } from '@retikz/data';
import type { JsonObject } from '@retikz/foundation';
import { scaleUtc as d3ScaleUtc, tickFormat as d3TickFormat } from 'd3-scale';

import type {
  ChannelScaleResolution,
  ChannelScaleMappingContext,
  ChannelScaleResolveContext,
  DomainPaddingScale,
  PositionScale,
  PositionScalePolicy,
} from '../../contract';
import { isBuiltinScaleOperation } from '../../contract';
import { RetikzPlotError } from '../../error';
import { DEFAULT_PLOT_COLORS, sampleSchemeColors, toHexColor } from '../../providers';
import type { IRPlotScaleOperation } from '../../schemas';
import type { ScaleResolveContext } from './types';

const COLOR_SCHEME_SCALE_TYPES: ReadonlySet<string> = new Set([
  'sequential',
  'diverging',
  'quantize',
  'quantile',
  'threshold',
]);

/** 按 `reverse` 开关定向二元数值范围；`reverse === true` 时返回 `[end, start]`，否则返回 `[start, end]` */
export const orientNumericRange = (range: readonly [number, number], reverse: boolean | undefined): [number, number] =>
  reverse === true ? [range[1], range[0]] : [range[0], range[1]];

/** 将宿主声明中的数学配置交给 Data，名称和布局选项不进入参数 */
export const dataScaleOperationOf = (operation: IRPlotScaleOperation): IRDataScaleOperation => {
  if (!isBuiltinScaleOperation(operation))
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
  if ((operation.type === 'sequential' || operation.type === 'diverging') && operation.scheme !== undefined)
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
  scales: ScaleResolveContext,
): ScaleResolution => {
  const definition = scales.registry.get(operation.type);
  if (definition === undefined) throw new RetikzPlotError(`unknown scale type "${operation.type}"`);
  if (!definition.isFieldCompatible(context.fieldType))
    throw new RetikzPlotError(`scale "${operation.name}" is incompatible with ${context.fieldType ?? 'untyped'} field`);
  try {
    return resolveScale(dataScaleOperationOf(operation), context, scales.registry);
  } catch (cause) {
    throw new RetikzPlotError(`scale "${operation.name}" failed to resolve`, { cause });
  }
};

/** 从数据视图的未知单元值取得可映射标量 */
export const scaleScalarOf = (value: unknown): IRDataScalarValue =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null;

/** 将独立数学映射投影为坐标消费者；`setRange` 接收逻辑布局范围并保持 `reverse` 方向，更新不改变其他视图 */
export const createPositionScale = (
  initial: ScaleResolution,
  type: string,
  policy: PositionScalePolicy,
  reverse?: boolean,
): PositionScale => {
  let current = initial;
  const numericRange = (): [number, number] => {
    const [start, end] = current.range;
    if (typeof start !== 'number' || typeof end !== 'number')
      throw new RetikzPlotError(`position scale "${type}" requires a numeric range`);
    return [start, end];
  };
  numericRange();
  if (current.rebuild === undefined)
    throw new RetikzPlotError(`position scale "${type}" requires independent range rebuilding`);
  return {
    coordinate: value => {
      const result = current.map(scaleScalarOf(value));
      if (result === undefined) return NaN;
      if (typeof result !== 'number' || !Number.isFinite(result))
        throw new RetikzPlotError(`position scale "${type}" must produce finite numbers`);
      return result;
    },
    domain: () => current.domain,
    get bandwidth() {
      return current.bandwidth ?? 0;
    },
    get step() {
      return current.step ?? 0;
    },
    get continuity() {
      return policy.continuity;
    },
    get tickKind() {
      return (
        policy.tickKind ??
        (policy.continuity === 'discrete' ? FieldMeasurementType.Categorical : FieldMeasurementType.Continuous)
      );
    },
    ticks: count => {
      if (policy.continuity === 'discrete') return { values: [...current.domain], labels: current.domain.map(String) };
      if (current.ticks === undefined) throw new RetikzPlotError(`scale "${type}" does not provide ticks`);
      const values = [...current.ticks(count)];
      const [low, high] = current.domain.map(Number);
      const timeFormatter =
        policy.tickKind === FieldMeasurementType.Temporal
          ? d3ScaleUtc().domain([low, high]).tickFormat(count)
          : undefined;
      const format =
        timeFormatter !== undefined
          ? (value: number) => timeFormatter(new Date(value))
          : d3TickFormat(low, high, count ?? 5);
      return { values, labels: values.map(value => format(value)) };
    },
    range: numericRange,
    setRange: range => {
      if (current.rebuild === undefined) throw new RetikzPlotError(`scale "${type}" does not support range rebuilding`);
      current = current.rebuild({ range: orientNumericRange(range, reverse) });
    },
  };
};

/** 为位置角色建立唯一的 Data 数学映射 */
export const resolvePositionMapping = (
  operation: IRPlotScaleOperation,
  values: ReadonlyArray<unknown>,
  range: readonly [number, number],
  context: ScaleResolveContext,
): ScaleResolution => {
  const mathematical = dataScaleOperationOf(operation);
  const builtin = isBuiltinScaleOperation(operation);
  if ((operation.type === 'band' || operation.type === 'point') && mathematical.domain === undefined)
    mathematical.domain = inferCategoryDomain([...values]);
  const mappedValues =
    builtin && mathematical.domain !== undefined
      ? []
      : values.map(value => (operation.type === 'time' ? (coerceTimestamp(value) ?? null) : scaleScalarOf(value)));
  try {
    return resolveScale(
      mathematical,
      {
        values: mappedValues,
        defaultRange: [...range],
      },
      context.registry,
    );
  } catch (cause) {
    throw new RetikzPlotError(`position scale "${operation.name}" failed to resolve`, { cause });
  }
};

/** 读取自动留白需要的数学能力；`createScale` 接收生效范围，其返回的 `PositionScale.setRange` 接收逻辑范围并保持 `reverse` */
export const createDomainPaddingScale = (
  mapping: ScaleResolution,
  name: string,
  policy: PositionScalePolicy,
  reverse?: boolean,
): DomainPaddingScale => {
  const rebuild = mapping.rebuild;
  if (rebuild === undefined) throw new RetikzPlotError(`scale "${name}" does not support mark domainPadding`);
  const normalized = rebuild({ range: [0, 1], clamp: false });
  const discrete = policy.continuity === 'discrete';
  const radial = policy.padding === 'radial';
  const square = (value: number): number => Math.sign(value) * value * value;
  const normalize = (value: unknown): number => {
    const mapped = normalized.map(scaleScalarOf(value));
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
      const domain: [number, number] = discrete
        ? [0, 1]
        : [
            resolveInvertedBound(-padding.lower * span, mapping.domain[0]),
            resolveInvertedBound(1 + padding.upper * span, mapping.domain[mapping.domain.length - 1]),
          ];
      const build = (next: readonly [number, number]): ScaleResolution => {
        const start = padding.lower + (discrete ? 0 : normalize(domain[0])) / span;
        const end = padding.lower + (discrete ? 1 : normalize(domain[1])) / span;
        const nextRange: [number, number] = radial
          ? [
              parameter(square(next[0]) + (square(next[1]) - square(next[0])) * start),
              parameter(square(next[0]) + (square(next[1]) - square(next[0])) * end),
            ]
          : [next[0] + (next[1] - next[0]) * start, next[0] + (next[1] - next[0]) * end];
        const padded = rebuild({ domain: discrete ? undefined : domain, range: nextRange });
        return { ...padded, range: [...next], rebuild: changes => build(changes.range ?? next) };
      };
      return createPositionScale(build(effectiveRange), name, policy, reverse);
    },
  };
};

/** 按颜色消费选择资源，实绘与图例从同一数学映射读取域和档位 */
export const resolveColorMapping = (
  operation: IRPlotScaleOperation,
  values: Array<unknown>,
  context: ChannelScaleResolveContext,
  scaleContext: ScaleResolveContext,
): ChannelScaleResolution => {
  const mathematical = dataScaleOperationOf(operation);
  const builtin = isBuiltinScaleOperation(operation);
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
    } else if ('scheme' in operation || COLOR_SCHEME_SCALE_TYPES.has(operation.type)) {
      const scheme =
        ('scheme' in operation ? operation.scheme : undefined) ??
        (operation.type === 'diverging'
          ? (context.defaultDivergingScheme ?? 'rdbu')
          : (context.defaultSequentialScheme ?? 'viridis'));
      if (operation.type === 'sequential' || operation.type === 'diverging') {
        if (mathematical.range === undefined) {
          mathematical.params = { ...mathematical.params, scheme };
          interpolators.set(scheme, context.resolveColorScheme(scheme));
        } else if ('scheme' in operation && operation.scheme !== undefined) {
          interpolators.set(operation.scheme, context.resolveColorScheme(operation.scheme));
        }
      } else if (
        mathematical.range === undefined &&
        (operation.type === 'quantize' || operation.type === 'quantile' || operation.type === 'threshold')
      ) {
        const count = operation.type === 'threshold' ? operation.breakpoints.length + 1 : (operation.count ?? 5);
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
      values: isBuiltinScaleOperation(operation) ? samples : values.map(scaleScalarOf),
      interpolators,
    },
    scaleContext.registry,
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
        return typeof probe === 'string' && CssColorSchema.safeParse(probe).success;
      }
    }
    return false;
  };

  const legend =
    operation.type === 'ordinal'
      ? 'categories'
      : mapping.thresholds !== undefined ||
          operation.type === 'quantize' ||
          operation.type === 'quantile' ||
          operation.type === 'threshold'
        ? 'bins'
        : !builtin
          ? isContinuousCustomColorMapping()
            ? 'continuous'
            : 'categories'
          : mapping.ticks !== undefined ||
              operation.type === 'sequential' ||
              operation.type === 'diverging' ||
              context.fieldType === FieldMeasurementType.Continuous ||
              context.fieldType === FieldMeasurementType.Temporal
            ? 'continuous'
            : 'categories';

  const validRangeColors = new Set<string>();
  const rangeColors: Array<string> = [];
  for (const value of mapping.range) {
    if (typeof value !== 'string' || !CssColorSchema.safeParse(value).success)
      throw new RetikzPlotError(`scale "${operation.name}" is not a color scale`);
    validRangeColors.add(value);
    rangeColors.push(value);
  }
  const edges = mapping.thresholds;
  const categories = legend === 'categories';
  const convert = (value: IRDataScalarValue | undefined): string | undefined => {
    if (value === undefined) return undefined;
    const mapped = mapping.map(value);
    if (mapped === undefined) return undefined;
    if (typeof mapped !== 'string' || (!validRangeColors.has(mapped) && mapped.trim().length === 0))
      throw new RetikzPlotError(`scale "${operation.name}" is not a color scale`);
    return (operation.type === 'sequential' || operation.type === 'diverging') &&
      /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(mapped)
      ? toHexColor(mapped)
      : mapped;
  };
  return {
    of: value => convert(isBuiltinScaleOperation(operation) && !ordinal ? toNumber(value) : scaleScalarOf(value)),
    legendForm: legend === 'continuous' ? 'ramp' : 'swatch',
    domain: legend === 'bins' ? [] : mapping.domain,
    range: !categories ? rangeColors : mapping.domain.map(value => convert(value) ?? ''),
    edges: edges === undefined ? undefined : [...edges],
    scaleType: operation.type,
  };
};
