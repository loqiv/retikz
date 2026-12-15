import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../error';
import { finiteFieldValuesOf, calculateSortedQuantile } from '../operators';
import type { DataRecord } from '../shared';
import { DensityBandwidthKind } from './constants';
import type { TransformContext } from './contract';
import { groupRowsByFields, linearSamplesOf, prepareSampleProvenance } from './shared';
import type { IRDataDensityTransform } from './types';

const DEFAULT_DENSITY_SAMPLE_COUNT = 64;

const DENSITY_EXTENT_BANDWIDTH_FACTOR = 3;

const GAUSSIAN_NORMALIZER = 1 / Math.sqrt(2 * Math.PI);

const calculateStandardDeviation = (values: ReadonlyArray<number>): number => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
};

const calculateSilvermanBandwidth = (sortedValues: Array<number>): number => {
  if (sortedValues.length < 2) {
    throw new RetikzDataError(
      'data: density transform with Silverman bandwidth requires at least two finite samples; pass an explicit bandwidth for single-value groups',
    );
  }

  const stdDev = calculateStandardDeviation(sortedValues);
  const iqr = calculateSortedQuantile(sortedValues, 0.75) - calculateSortedQuantile(sortedValues, 0.25);
  const robustScale = iqr > 0 ? Math.min(stdDev, iqr / 1.34) : stdDev;
  const bandwidth = 0.9 * robustScale * sortedValues.length ** (-1 / 5);
  if (!isFiniteNumber(bandwidth) || bandwidth <= 0) {
    throw new RetikzDataError(
      'data: density transform could not compute a positive Silverman bandwidth; values may be identical, pass an explicit bandwidth',
    );
  }

  return bandwidth;
};

const calculateDensityBandwidth = (operation: IRDataDensityTransform, sortedValues: Array<number>): number => {
  if (operation.params.bandwidth?.kind === DensityBandwidthKind.Value) return operation.params.bandwidth.value;
  return calculateSilvermanBandwidth(sortedValues);
};

const calculateSampleExtent = (
  operation: IRDataDensityTransform,
  values: ReadonlyArray<number>,
  sorted: boolean,
  bandwidth: number,
): [number, number] => {
  if (operation.params.extent !== undefined) return operation.params.extent;

  let min: number;
  let max: number;
  if (sorted) {
    min = values[0];
    max = values[values.length - 1];
  } else {
    min = Infinity;
    max = -Infinity;
    for (const value of values) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }

  return [min - DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth, max + DENSITY_EXTENT_BANDWIDTH_FACTOR * bandwidth];
};

const gaussian = (value: number): number => GAUSSIAN_NORMALIZER * Math.exp(-0.5 * value * value);

const densityAt = (x: number, values: ReadonlyArray<number>, bandwidth: number): number => {
  const sum = values.reduce((acc, value) => acc + gaussian((x - value) / bandwidth) / bandwidth, 0);
  return sum / values.length;
};

/** 返回 density transform 读取的源字段 */
export const densityInputFields = (operation: IRDataDensityTransform): Array<string> => [
  operation.params.field,
  ...(operation.params.groupBy ?? []),
];

/** density：一维 Gaussian KDE 采样，每组输出 sampleCount 行 */
export const applyDensity = (
  rows: Array<DataRecord>,
  operation: IRDataDensityTransform,
  context: TransformContext,
): Array<DataRecord> =>
  groupRowsByFields(rows, operation.params.groupBy).flatMap(group => {
    const rawValues = finiteFieldValuesOf(group.rows, operation.params.field);
    if (rawValues.length === 0) {
      throw new RetikzDataError(`data: density transform field "${operation.params.field}" has no finite values`);
    }

    const needsSort = operation.params.bandwidth?.kind !== DensityBandwidthKind.Value;
    const values = needsSort ? rawValues.sort((a, b) => a - b) : rawValues;
    const bandwidth = calculateDensityBandwidth(operation, values);
    const extent = calculateSampleExtent(operation, values, needsSort, bandwidth);
    const sampleCount = operation.params.sampleCount ?? DEFAULT_DENSITY_SAMPLE_COUNT;

    const attachSource = prepareSampleProvenance(group.rows, context);
    return linearSamplesOf(extent, sampleCount).map(x =>
      attachSource({
        ...group.values,
        [operation.params.xAs]: x,
        [operation.params.densityAs]: densityAt(x, values, bandwidth),
      }),
    );
  });
