import { PositiveNumberSchema } from '@retikz/foundation';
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
import { FieldMeasurementType, coerceTimestamp } from '../../model';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution } from '../contract';
import { resolveNumericDomain, resolveNumericRange, resolveOutputRange } from './shared';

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

const symlogParamsSchema = continuousParamsSchema.extend({ constant: PositiveNumberSchema.default(1) });

/** 校验并提取连续比例尺重建时的二元有限数值域 */
const parseNumericRebuildDomain = (
  domain: ReadonlyArray<string | number | boolean>,
  valid: (value: number) => boolean,
): [number, number] => {
  if (domain.length !== 2 || !isFiniteNumber(domain[0]) || !isFiniteNumber(domain[1]))
    throw new RetikzDataError('rebuilt domain must be a two-element finite numeric range');
  if (!valid(domain[0]) || !valid(domain[1]))
    throw new RetikzDataError('rebuilt domain must satisfy the scale input constraints');
  return [domain[0], domain[1]];
};

/** 校验并提取时间比例尺的二元时间戳域（支持毫秒时间戳与 ISO 时间字符串） */
const parseTimeDomain = (domain: ReadonlyArray<IRDataScalarValue>, label: string): [number, number] => {
  if (domain.length !== 2) throw new RetikzDataError(`${label} requires two temporal domain endpoints`);
  const start = coerceTimestamp(domain[0]);
  const end = coerceTimestamp(domain[1]);
  if (start === undefined || end === undefined)
    throw new RetikzDataError(`${label} requires valid timestamps or ISO date strings (got [${domain.join(', ')}])`);
  return [start, end];
};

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
      if (changes.domain !== undefined) copy.domain(parseNumericRebuildDomain(changes.domain, valid));
      if (changes.range !== undefined) copy.range([...changes.range]);
      if (changes.clamp !== undefined) copy.clamp(changes.clamp);
      return continuousResolution(copy, options);
    },
  };
};

export const linearDefinition = defineScale({
  kind: BuiltinDataScale.Linear,
  paramsSchema: linearParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const domain = resolveNumericDomain(context);
    if (params.interpolation === 'color') {
      const range = resolveOutputRange(context);
      if (range.length !== 2 || typeof range[0] !== 'string' || typeof range[1] !== 'string')
        throw new RetikzDataError('color interpolation requires two string endpoints');
      const scale = d3ScaleLinear<string>().domain(domain).range([range[0], range[1]]).clamp(params.clamp);
      if (params.nice) scale.nice();
      const finalDomain = scale.domain();
      const map = (value: IRDataScalarValue): string | undefined => (isFiniteNumber(value) ? scale(value) : undefined);
      return {
        map,
        domain: finalDomain,
        range,
      };
    }
    const scale = d3ScaleLinear().domain(domain).range(resolveNumericRange(context)).clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const logDefinition = defineScale({
  kind: BuiltinDataScale.Log,
  paramsSchema: logParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const domain = resolveNumericDomain(context, value => value > 0, [1, 10]);
    if (domain.some(value => value <= 0)) throw new RetikzDataError('log domain must be strictly positive');
    const scale = d3ScaleLog().base(params.base).domain(domain).range(resolveNumericRange(context)).clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale, { valid: value => value > 0 });
  },
});

export const powDefinition = defineScale({
  kind: BuiltinDataScale.Pow,
  paramsSchema: powParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const domain = resolveNumericDomain(context);
    if (!Number.isInteger(params.exponent) && domain.some(value => value < 0))
      throw new RetikzDataError('non-integer power requires a non-negative domain');
    const scale = d3ScalePow()
      .exponent(params.exponent)
      .domain(domain)
      .range(resolveNumericRange(context))
      .clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale, {
      valid: value => Number.isInteger(params.exponent) || value >= 0,
    });
  },
});

export const sqrtDefinition = defineScale({
  kind: BuiltinDataScale.Sqrt,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const domain = resolveNumericDomain(context, value => value >= 0);
    if (domain.some(value => value < 0)) throw new RetikzDataError('sqrt domain must be non-negative');
    const scale = d3ScalePow().exponent(0.5).domain(domain).range(resolveNumericRange(context)).clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale, { valid: value => value >= 0 });
  },
});

export const symlogDefinition = defineScale({
  kind: BuiltinDataScale.Symlog,
  paramsSchema: symlogParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const scale = d3ScaleSymlog()
      .constant(params.constant)
      .domain(resolveNumericDomain(context))
      .range(resolveNumericRange(context))
      .clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const radialDefinition = defineScale({
  kind: BuiltinDataScale.Radial,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    const scale = d3ScaleRadial()
      .domain(resolveNumericDomain(context, value => value >= 0))
      .range(resolveNumericRange(context))
      .clamp(params.clamp);
    if (params.nice) scale.nice();
    return continuousResolution(scale);
  },
});

export const timeDefinition = defineScale({
  kind: BuiltinDataScale.Time,
  paramsSchema: continuousParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => {
    let domain: [number, number];
    if (context.domain !== undefined) {
      domain = parseTimeDomain(context.domain, 'time scale');
    } else {
      // ⚡单遍流式求时间戳极值，避免为全量输入构造临时 number[] 再二次扫描
      let min = Infinity;
      let max = -Infinity;
      for (const value of context.values) {
        const stamp = coerceTimestamp(value);
        if (stamp !== undefined) {
          if (stamp < min) min = stamp;
          if (stamp > max) max = stamp;
        }
      }
      domain = min === Infinity ? [0, 1] : [min, max];
    }
    const scale = d3ScaleUtc().domain(domain).range(resolveNumericRange(context)).clamp(params.clamp);
    if (params.nice) scale.nice();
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
        invert: value => {
          const input = numeric.invert(value);
          return Number.isFinite(input) ? input : undefined;
        },
        rebuild: changes => {
          const copy = current.copy();
          const rebuiltDomain =
            changes.domain === undefined ? undefined : parseTimeDomain(changes.domain, 'time scale rebuild');
          if (rebuiltDomain !== undefined) copy.domain(rebuiltDomain);
          if (changes.range !== undefined) copy.range([...changes.range]);
          if (changes.clamp !== undefined) copy.clamp(changes.clamp);
          return createResolution(copy, rebuiltDomain ?? finalDomain);
        },
      };
    };
    return createResolution(scale, params.nice ? undefined : domain);
  },
});
