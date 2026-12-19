import { NonNegativeIntegerSchema, PositiveIntegerSchema } from '@retikz/foundation';
import { isFiniteNumber } from '@retikz/math';
import {
  scaleBand as d3ScaleBand,
  scaleOrdinal as d3ScaleOrdinal,
  scalePoint as d3ScalePoint,
  scaleQuantile as d3ScaleQuantile,
  scaleQuantize as d3ScaleQuantize,
  scaleThreshold as d3ScaleThreshold,
} from 'd3-scale';
import { array, enum as zodEnum, number, strictObject } from 'zod';

import { RetikzDataError } from '../../error';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution, ScaleResolveContext, ScaleValue } from '../contract';
import {
  isCategoryFieldCompatible,
  isContinuousFieldCompatible,
  numericDomain,
  numericRange,
  outputRange,
} from './shared';

const ordinalParamsSchema = strictObject({
  unknown: zodEnum(['missing', 'extend']).default('missing'),
  step: PositiveIntegerSchema.default(1),
  offset: NonNegativeIntegerSchema.default(0),
});

const bandParamsSchema = strictObject({
  paddingInner: number().min(0).max(1).default(0),
  paddingOuter: number().min(0).max(1).default(0),
  align: number().min(0).max(1).default(0.5),
});

const pointParamsSchema = strictObject({
  padding: number().min(0).max(1).default(0),
  align: number().min(0).max(1).default(0.5),
});

const binsParamsSchema = strictObject({ count: number().int().positive().optional() }).describe(
  'Binning parameters only. Without an explicit count the number of bins follows the output range.',
);

const thresholdParamsSchema = strictObject({ breakpoints: array(number()) });

const DEFAULT_ORDINAL = ordinalParamsSchema.parse({});
const DEFAULT_BAND = bandParamsSchema.parse({});
const DEFAULT_POINT = pointParamsSchema.parse({});

/** 按首次出现顺序去重构建分类输入域，跳过 `null` 缺失值 */
const categoryDomain = (context: ScaleResolveContext): Array<string | number | boolean> => {
  const domain = new Set<string | number | boolean>();
  for (const value of context.domain ?? context.values) if (value !== null) domain.add(value);
  return [...domain];
};

/** 将 D3 `band` / `point` 比例尺封装为 `ScaleResolution`；`band` 映射返回区间中心点并提供 `bandwidth` */
const categoryResolution = (
  scale:
    | ReturnType<typeof d3ScaleBand<string | number | boolean>>
    | ReturnType<typeof d3ScalePoint<string | number | boolean>>,
  band: boolean,
): ScaleResolution => {
  const domain = scale.domain();
  const halfBandwidth = band ? scale.bandwidth() / 2 : 0;
  const map = (value: IRDataScalarValue): number | undefined => {
    if (value === null) return undefined;
    const start = scale(value);
    return start === undefined ? undefined : start + halfBandwidth;
  };
  return {
    map,
    domain,
    range: scale.range(),
    bandwidth: band ? scale.bandwidth() : undefined,
    step: scale.step(),
    rebuild: changes => {
      const copy = scale.copy();
      if (changes.domain !== undefined) copy.domain([...changes.domain]);
      if (changes.range !== undefined) copy.range([...changes.range]);
      return categoryResolution(copy, band);
    },
  };
};

/** 将 D3 分档比例尺（`quantize` / `quantile` / `threshold`）封装为带 `thresholds` 边界的 `ScaleResolution` */
const binsResolution = (
  domain: Array<number>,
  range: Array<ScaleValue>,
  edges: Array<number>,
  evaluate: (value: number) => ScaleValue | undefined,
): ScaleResolution => ({
  map: value => (isFiniteNumber(value) ? evaluate(value) : undefined),
  domain,
  range,
  thresholds: edges,
});

export const ordinalDefinition = defineScale({
  type: BuiltinDataScale.Ordinal,
  paramsSchema: ordinalParamsSchema,
  isFieldCompatible: isCategoryFieldCompatible,
  resolve: (context, params) => {
    const domain = categoryDomain(context);
    const range = outputRange(context);
    const step = params.step ?? DEFAULT_ORDINAL.step;
    const offset = params.offset ?? DEFAULT_ORDINAL.offset;
    const indexedRange =
      step === 1 && offset === 0 ? range : range.map((_value, index) => range[(index * step + offset) % range.length]);
    const scale = d3ScaleOrdinal<string | number | boolean, ScaleValue, undefined>().domain(domain).range(indexedRange);
    const extend = (params.unknown ?? DEFAULT_ORDINAL.unknown) === 'extend';
    if (!extend) scale.unknown(undefined);
    return {
      map: value => (value === null ? undefined : scale(value)),
      get domain() {
        return scale.domain();
      },
      range: indexedRange,
    };
  },
});

export const bandDefinition = defineScale({
  type: BuiltinDataScale.Band,
  paramsSchema: bandParamsSchema,
  isFieldCompatible: isCategoryFieldCompatible,
  resolve: (context, params) =>
    categoryResolution(
      d3ScaleBand<string | number | boolean>()
        .domain(categoryDomain(context))
        .range(numericRange(context))
        .paddingInner(params.paddingInner ?? DEFAULT_BAND.paddingInner)
        .paddingOuter(params.paddingOuter ?? DEFAULT_BAND.paddingOuter)
        .align(params.align ?? DEFAULT_BAND.align),
      true,
    ),
});

export const pointDefinition = defineScale({
  type: BuiltinDataScale.Point,
  paramsSchema: pointParamsSchema,
  isFieldCompatible: isCategoryFieldCompatible,
  resolve: (context, params) =>
    categoryResolution(
      d3ScalePoint<string | number | boolean>()
        .domain(categoryDomain(context))
        .range(numericRange(context))
        .padding(params.padding ?? DEFAULT_POINT.padding)
        .align(params.align ?? DEFAULT_POINT.align),
      false,
    ),
});

export const quantizeDefinition = defineScale({
  type: BuiltinDataScale.Quantize,
  paramsSchema: binsParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const range = outputRange(context);
    if (params.count !== undefined && params.count !== range.length)
      throw new RetikzDataError('range length must equal count');
    const scale = d3ScaleQuantize<ScaleValue>().domain(numericDomain(context)).range(range);
    return binsResolution(scale.domain(), range, scale.thresholds(), scale);
  },
});

export const quantileDefinition = defineScale({
  type: BuiltinDataScale.Quantile,
  paramsSchema: binsParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const range = outputRange(context);
    if (params.count !== undefined && params.count !== range.length)
      throw new RetikzDataError('range length must equal count');
    const scale = d3ScaleQuantile<ScaleValue>().domain(context.values.filter(isFiniteNumber)).range(range);
    if (scale.domain().length === 0) {
      return { map: value => (isFiniteNumber(value) ? scale(value) : undefined), domain: [], range };
    }
    return binsResolution(scale.domain(), range, scale.quantiles(), scale);
  },
});

export const thresholdDefinition = defineScale({
  type: BuiltinDataScale.Threshold,
  paramsSchema: thresholdParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const range = outputRange(context);
    const edges = params.breakpoints;
    if (range.length !== edges.length + 1)
      throw new RetikzDataError('threshold range length must equal breakpoints.length + 1');
    if (edges.some((edge, index) => index > 0 && edge <= edges[index - 1]))
      throw new RetikzDataError('breakpoints must be strictly increasing');
    const scale = d3ScaleThreshold<number, ScaleValue>().domain(edges).range(range);
    return binsResolution([...edges], range, [...edges], scale);
  },
});
