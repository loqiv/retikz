import { isFiniteNumber } from '@retikz/math';
import {
  scaleLinear as d3ScaleLinear,
  scaleLog as d3ScaleLog,
  scalePow as d3ScalePow,
  scaleRadial as d3ScaleRadial,
  scaleSymlog as d3ScaleSymlog,
  scaleUtc as d3ScaleUtc,
} from 'd3-scale';
import type { ScaleContinuousNumeric as D3ScaleContinuousNumeric } from 'd3-scale';
import { boolean, enum as zodEnum, number, strictObject } from 'zod';

import { RetikzDataError } from '../../error';
import { coerceTimestamp } from '../../model';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution } from '../contract';
import { isContinuousFieldCompatible, numericDomain, numericRange, outputRange } from './shared';

/** 连续数值比例尺共用的实例参数 Schema（`nice` 与 `clamp`） */
const continuousParamsSchema = strictObject({
  nice: boolean()
    .default(false)
    .describe(
      'Round the input domain endpoints to convenient ticks; false leaves them unchanged. Independent of clamping.',
    ),
  clamp: boolean()
    .default(false)
    .describe('Limit out-of-domain inputs to the nearest endpoint. Does not round or extend the domain.'),
});

const linearParamsSchema = continuousParamsSchema.extend({
  interpolation: zodEnum(['number', 'color']).default('number'),
});

const logParamsSchema = continuousParamsSchema
  .extend({ base: number().gt(1).default(10) })
  .describe('Instance parameters for a logarithmic mapping: base is the logarithm base.');

const powParamsSchema = continuousParamsSchema.extend({ exponent: number().default(2) });

const symlogParamsSchema = continuousParamsSchema.extend({ constant: number().positive().default(1) });

const DEFAULT_CONTINUOUS = continuousParamsSchema.parse({});
const DEFAULT_INTERPOLATION = linearParamsSchema.shape.interpolation.parse(undefined);
const DEFAULT_LOG_BASE = logParamsSchema.shape.base.parse(undefined);
const DEFAULT_EXPONENT = powParamsSchema.shape.exponent.parse(undefined);
const DEFAULT_SYMLOG_CONSTANT = symlogParamsSchema.shape.constant.parse(undefined);

/** 将 D3 连续比例尺封装为 `ScaleResolution`，提供前置合法性过滤与基于独立副本的 `rebuild` */
const continuousResolution = (
  scale: D3ScaleContinuousNumeric<number, number>,
  options: { valid?: (value: number) => boolean } = {},
): ScaleResolution => {
  const valid = options.valid ?? (() => true);
  const domain = scale.domain();
  const resolvedRange = scale.range();
  const map = (value: IRDataScalarValue): number | undefined => {
    if (!isFiniteNumber(value) || !valid(value)) return undefined;
    const mapped = scale(value);
    return Number.isFinite(mapped) ? mapped : undefined;
  };
  return {
    map,
    domain,
    range: resolvedRange,
    ticks: (count = 5) => scale.ticks(count),
    invert: value => {
      const input = scale.invert(value);
      return Number.isFinite(input) && valid(input) ? input : undefined;
    },
    rebuild: changes => {
      const copy = scale.copy();
      if (changes.domain !== undefined) {
        if (changes.domain.some(value => !isFiniteNumber(value) || !valid(value)))
          throw new RetikzDataError('rebuilt domain must satisfy the scale input constraints');
        copy.domain([...changes.domain]);
      }
      if (changes.range !== undefined) copy.range([...changes.range]);
      if (changes.clamp !== undefined) copy.clamp(changes.clamp);
      return continuousResolution(copy, options);
    },
  };
};

export const linearDefinition = defineScale({
  type: BuiltinDataScale.Linear,
  paramsSchema: linearParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const domain = numericDomain(context);
    if ((params.interpolation ?? DEFAULT_INTERPOLATION) === 'color') {
      const range = outputRange(context);
      if (range.length !== 2 || typeof range[0] !== 'string' || typeof range[1] !== 'string')
        throw new RetikzDataError('color interpolation requires two string endpoints');
      const scale = d3ScaleLinear<string>()
        .domain(domain)
        .range([range[0], range[1]])
        .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
      if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
      const finalDomain = scale.domain();
      const map = (value: IRDataScalarValue): string | undefined => (isFiniteNumber(value) ? scale(value) : undefined);
      return {
        map,
        domain: finalDomain,
        range,
      };
    }
    const scale = d3ScaleLinear()
      .domain(domain)
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const logDefinition = defineScale({
  type: BuiltinDataScale.Log,
  paramsSchema: logParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const domain = numericDomain(context, value => value > 0, [1, 10]);
    if (domain.some(value => value <= 0)) throw new RetikzDataError('log domain must be strictly positive');
    const scale = d3ScaleLog()
      .base(params.base ?? DEFAULT_LOG_BASE)
      .domain(domain)
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale, { valid: value => value > 0 });
  },
});

export const powDefinition = defineScale({
  type: BuiltinDataScale.Pow,
  paramsSchema: powParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const exponent = params.exponent ?? DEFAULT_EXPONENT;
    const domain = numericDomain(context);
    if (!Number.isInteger(exponent) && domain.some(value => value < 0))
      throw new RetikzDataError('non-integer power requires a non-negative domain');
    const scale = d3ScalePow()
      .exponent(exponent)
      .domain(domain)
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale, {
      valid: value => Number.isInteger(exponent) || value >= 0,
    });
  },
});

export const sqrtDefinition = defineScale({
  type: BuiltinDataScale.Sqrt,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const domain = numericDomain(context, value => value >= 0);
    if (domain.some(value => value < 0)) throw new RetikzDataError('sqrt domain must be non-negative');
    const scale = d3ScalePow()
      .exponent(0.5)
      .domain(domain)
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale, { valid: value => value >= 0 });
  },
});

export const symlogDefinition = defineScale({
  type: BuiltinDataScale.Symlog,
  paramsSchema: symlogParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const scale = d3ScaleSymlog()
      .constant(params.constant ?? DEFAULT_SYMLOG_CONSTANT)
      .domain(numericDomain(context))
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const radialDefinition = defineScale({
  type: BuiltinDataScale.Radial,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    const scale = d3ScaleRadial()
      .domain(numericDomain(context, value => value >= 0))
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (params.nice ?? DEFAULT_CONTINUOUS.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const timeDefinition = defineScale({
  type: BuiltinDataScale.Time,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: isContinuousFieldCompatible,
  resolve: (context, params) => {
    let domain: [number, number];
    if (context.domain !== undefined) {
      domain = numericDomain(context);
    } else {
      const values: Array<number> = [];
      for (const value of context.values) {
        const stamp = coerceTimestamp(value);
        if (stamp !== undefined) values.push(stamp);
      }
      domain = numericDomain({ ...context, values });
    }
    const nice = params.nice ?? DEFAULT_CONTINUOUS.nice;
    const scale = d3ScaleUtc()
      .domain(domain)
      .range(numericRange(context))
      .clamp(params.clamp ?? DEFAULT_CONTINUOUS.clamp);
    if (nice) scale.nice();
    const createResolution = (current: typeof scale, finalDomain = current.domain().map(Number)): ScaleResolution => {
      const numeric = d3ScaleLinear().domain(finalDomain).range(current.range()).clamp(current.clamp());
      return {
        map: value => {
          const stamp = coerceTimestamp(value);
          return stamp === undefined ? undefined : numeric(stamp);
        },
        domain: finalDomain,
        range: current.range(),
        ticks: (count = 5) => current.ticks(count).map(Number),
        invert: value => numeric.invert(value),
        rebuild: changes => {
          const copy = current.copy();
          if (changes.domain !== undefined) copy.domain([...changes.domain]);
          if (changes.range !== undefined) copy.range([...changes.range]);
          if (changes.clamp !== undefined) copy.clamp(changes.clamp);
          return createResolution(copy, changes.domain === undefined ? finalDomain : [...changes.domain]);
        },
      };
    };
    return createResolution(scale, nice ? undefined : domain);
  },
});
