import { isFiniteNumber } from '@retikz/math';
import { scaleLinear as d3ScaleLinear } from 'd3-scale';
import { strictObject, string } from 'zod';

import { RetikzDataError } from '../../error';
import { FieldMeasurementType } from '../../model';
import type { IRDataScalarValue } from '../../model';
import { BuiltinDataScale } from '../constants';
import { defineScale } from '../contract';
import type { ScaleResolution, ScaleResolveContext, ScaleValue } from '../contract';
import { resolveNumericDomain } from './shared';

const gradientParamsSchema = strictObject({
  scheme: string()
    .optional()
    .describe('Name of a registered interpolator. Omit to interpolate the supplied range directly.'),
});

/** 构建顺序（`sequential`）与发散（`diverging`）渐变映射：显式 `range` 优先于命名 `scheme`，后者优先于宿主 `defaultRange` */
const gradientResolution = (
  context: ScaleResolveContext,
  scheme: string | undefined,
  diverging: boolean,
): ScaleResolution => {
  const extent = resolveNumericDomain(context);
  const domain = context.domain ?? (diverging ? [extent[0], (extent[0] + extent[1]) / 2, extent[1]] : extent);
  if (!domain.every(isFiniteNumber))
    throw new RetikzDataError(`gradient domain requires finite numbers (got [${domain.join(', ')}])`);
  if (context.domain !== undefined && domain.some((value, index) => index > 0 && value <= domain[index - 1]))
    throw new RetikzDataError('gradient domain must be strictly increasing');

  const interpolator =
    context.range !== undefined || scheme === undefined ? undefined : context.interpolators?.get(scheme);
  if (context.range === undefined && scheme !== undefined && interpolator === undefined)
    throw new RetikzDataError(`unknown gradient interpolator scheme: ${scheme}`);

  const range = context.range ?? (interpolator === undefined ? context.defaultRange : undefined);
  if (range === undefined && interpolator === undefined)
    throw new RetikzDataError('gradient requires a range or registered interpolator');

  const expected = diverging ? 3 : 2;
  if (domain.length !== expected) throw new RetikzDataError(`gradient requires ${expected} domain endpoints`);
  if (range !== undefined && (range.length !== expected || !range.every(value => typeof value === 'string')))
    throw new RetikzDataError(`gradient requires ${expected} string endpoints`);

  const effectiveRange = range === undefined ? undefined : context.reverse === true ? [...range].reverse() : [...range];
  const linear =
    effectiveRange === undefined
      ? undefined
      : d3ScaleLinear<ScaleValue>().domain(domain).range(effectiveRange).clamp(true);
  const calculateGradientFraction = (value: number): number => {
    const low = domain[0];
    const high = domain[domain.length - 1];
    if (!diverging) return high === low ? 0.5 : Math.max(0, Math.min(1, (value - low) / (high - low)));
    if (value <= low) return 0;
    if (value >= high) return 1;

    const mid = domain[1];
    if (value <= mid) return mid === low ? 0 : (0.5 * (value - low)) / (mid - low);
    return high === mid ? 1 : 0.5 + (0.5 * (value - mid)) / (high - mid);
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
  resolve: (context, params) => gradientResolution(context, params.scheme, false),
});

export const divergingDefinition = defineScale({
  kind: BuiltinDataScale.Diverging,
  paramsSchema: gradientParamsSchema,
  isFieldCompatible: fieldType => fieldType === undefined || fieldType === FieldMeasurementType.Continuous,
  resolve: (context, params) => gradientResolution(context, params.scheme, true),
});
