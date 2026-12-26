import { isFiniteNumber } from '@retikz/math';
import { scaleLinear as d3ScaleLinear } from 'd3-scale';
import { string } from 'zod';
import type { infer as ZodInfer } from 'zod';

import { RetikzDataError } from '../../error';
import { FieldMeasurementType } from '../../model';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution, ScaleResolveContext, ScaleValue } from '../contract';
import { continuousParamsSchema, resolveNumericDomain } from './shared';

const gradientParamsSchema = continuousParamsSchema.extend({
  scheme: string()
    .optional()
    .describe('Name of a registered interpolator. Omit to interpolate the supplied range directly.'),
});

type GradientParams = ZodInfer<typeof gradientParamsSchema>;

/** 构建顺序（`sequential`）与发散（`diverging`）渐变映射：显式 `range` 优先于命名 `scheme`，后者优先于宿主 `defaultRange` */
const gradientResolution = (
  context: ScaleResolveContext,
  params: GradientParams,
  diverging: boolean,
): ScaleResolution => {
  const extent = resolveNumericDomain(context);
  const rawDomain = context.domain ?? (diverging ? [extent[0], (extent[0] + extent[1]) / 2, extent[1]] : extent);
  if (!rawDomain.every(isFiniteNumber))
    throw new RetikzDataError(`gradient domain requires finite numbers (got [${rawDomain.join(', ')}])`);
  if (context.domain !== undefined && rawDomain.some((value, index) => index > 0 && value <= rawDomain[index - 1]))
    throw new RetikzDataError('gradient domain must be strictly increasing');

  const interpolator =
    context.range !== undefined || params.scheme === undefined ? undefined : context.interpolators?.get(params.scheme);
  if (context.range === undefined && params.scheme !== undefined && interpolator === undefined)
    throw new RetikzDataError(`unknown gradient interpolator scheme: ${params.scheme}`);

  const range = context.range ?? (interpolator === undefined ? context.defaultRange : undefined);
  if (range === undefined && interpolator === undefined)
    throw new RetikzDataError('gradient requires a range or registered interpolator');

  const expected = diverging ? 3 : 2;
  if (rawDomain.length !== expected) throw new RetikzDataError(`gradient requires ${expected} domain endpoints`);
  if (range !== undefined && (range.length !== expected || !range.every(value => typeof value === 'string')))
    throw new RetikzDataError(`gradient requires ${expected} string endpoints`);

  const domain: Array<number> = params.nice ? d3ScaleLinear().domain(rawDomain).nice().domain() : [...rawDomain];

  const effectiveRange = range === undefined ? undefined : context.reverse === true ? [...range].reverse() : [...range];
  const linear =
    effectiveRange === undefined
      ? undefined
      : d3ScaleLinear<ScaleValue>().domain(domain).range(effectiveRange).clamp(params.clamp);
  const calculateGradientFraction = (value: number): number => {
    const low = domain[0];
    const high = domain[domain.length - 1];
    if (!diverging) {
      if (high === low) return 0.5;
      const fraction = (value - low) / (high - low);
      return params.clamp ? Math.max(0, Math.min(1, fraction)) : fraction;
    }

    const mid = domain[1];
    if (value <= mid) {
      if (mid === low) return 0;
      const fraction = (0.5 * (value - low)) / (mid - low);
      return params.clamp ? Math.max(0, fraction) : fraction;
    }
    if (high === mid) return 1;
    const fraction = 0.5 + (0.5 * (value - mid)) / (high - mid);
    return params.clamp ? Math.min(1, fraction) : fraction;
  };

  const map = (value: IRDataScalarValue): ScaleValue | undefined => {
    if (!isFiniteNumber(value)) return undefined;
    if (linear !== undefined) return linear(value);
    const fraction = calculateGradientFraction(value);
    return interpolator?.(context.reverse === true ? 1 - fraction : fraction);
  };

  return {
    map,
    domain,
    range: effectiveRange ?? domain.map(value => map(value) ?? ''),
  };
};

export const sequentialDefinition = defineScale({
  kind: BuiltinDataScale.Sequential,
  paramsSchema: gradientParamsSchema,
  isFieldCompatible: fieldType => fieldType !== FieldMeasurementType.Categorical,
  resolve: (context, params) => gradientResolution(context, params, false),
});

export const divergingDefinition = defineScale({
  kind: BuiltinDataScale.Diverging,
  paramsSchema: gradientParamsSchema,
  isFieldCompatible: fieldType => fieldType === undefined || fieldType === FieldMeasurementType.Continuous,
  resolve: (context, params) => gradientResolution(context, params, true),
});
