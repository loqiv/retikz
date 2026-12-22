import { NonNegativeIntegerSchema, NormalizedFractionSchema, PositiveIntegerSchema } from '@retikz/foundation';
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
import { FieldMeasurementType } from '../../model';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution, ScaleResolveContext, ScaleValue } from '../contract';
import { resolveNumericDomain, resolveNumericRange, resolveOutputRange } from './shared';

const ordinalParamsSchema = strictObject({
  unknown: zodEnum(['missing', 'extend']).default('missing'),
  step: PositiveIntegerSchema.default(1),
  offset: NonNegativeIntegerSchema.default(0),
});

const bandParamsSchema = strictObject({
  paddingInner: NormalizedFractionSchema.default(0),
  paddingOuter: NormalizedFractionSchema.default(0),
  align: NormalizedFractionSchema.default(0.5),
});

const pointParamsSchema = strictObject({
  padding: NormalizedFractionSchema.default(0),
  align: NormalizedFractionSchema.default(0.5),
});

const binsParamsSchema = strictObject({ count: PositiveIntegerSchema.optional() }).describe(
  'Binning parameters only. Without an explicit count the number of bins follows the output range.',
);

const thresholdParamsSchema = strictObject({ breakpoints: array(number()) });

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
  kind: BuiltinDataScale.Ordinal,
  paramsSchema: ordinalParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Temporal,
  resolve: (context, params) => {
    const domain = categoryDomain(context);
    const range = resolveOutputRange(context, { applyReverse: false });
    const { step, offset } = params;
    const indexedRange =
      step === 1 && offset === 0 ? range : range.map((_value, index) => range[(index * step + offset) % range.length]);
    const effectiveRange = context.reverse === true ? indexedRange.reverse() : indexedRange;
    const scale = d3ScaleOrdinal<string | number | boolean, ScaleValue, undefined>()
      .domain(domain)
      .range(effectiveRange);
    if (params.unknown !== 'extend') scale.unknown(undefined);
    return {
      map: value => (value === null ? undefined : scale(value)),
      get domain() {
        return scale.domain();
      },
      range: effectiveRange,
    };
  },
});

export const bandDefinition = defineScale({
  kind: BuiltinDataScale.Band,
  paramsSchema: bandParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Temporal,
  resolve: (context, params) =>
    categoryResolution(
      d3ScaleBand<string | number | boolean>()
        .domain(categoryDomain(context))
        .range(resolveNumericRange(context))
        .paddingInner(params.paddingInner)
        .paddingOuter(params.paddingOuter)
        .align(params.align),
      true,
    ),
});

export const pointDefinition = defineScale({
  kind: BuiltinDataScale.Point,
  paramsSchema: pointParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Temporal,
  resolve: (context, params) =>
    categoryResolution(
      d3ScalePoint<string | number | boolean>()
        .domain(categoryDomain(context))
        .range(resolveNumericRange(context))
        .padding(params.padding)
        .align(params.align),
      false,
    ),
});

export const quantizeDefinition = defineScale({
  kind: BuiltinDataScale.Quantize,
  paramsSchema: binsParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const range = resolveOutputRange(context);
    if (params.count !== undefined && params.count !== range.length)
      throw new RetikzDataError('range length must equal count');
    const scale = d3ScaleQuantize<ScaleValue>().domain(resolveNumericDomain(context)).range(range);
    return binsResolution(scale.domain(), range, scale.thresholds(), scale);
  },
});

export const quantileDefinition = defineScale({
  kind: BuiltinDataScale.Quantile,
  paramsSchema: binsParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const range = resolveOutputRange(context);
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
  kind: BuiltinDataScale.Threshold,
  paramsSchema: thresholdParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const range = resolveOutputRange(context);
    const edges = params.breakpoints;
    if (range.length !== edges.length + 1)
      throw new RetikzDataError('threshold range length must equal breakpoints.length + 1');
    if (edges.some((edge, index) => index > 0 && edge <= edges[index - 1]))
      throw new RetikzDataError('breakpoints must be strictly increasing');
    const scale = d3ScaleThreshold<number, ScaleValue>().domain(edges).range(range);
    return binsResolution([...edges], range, [...edges], scale);
  },
});
