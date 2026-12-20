import { isFiniteNumber } from '@retikz/math';

import { RetikzDataError } from '../../error';
import { FieldMeasurementType } from '../../model';
import type { ScaleResolveContext, ScaleValue } from '../contract';

/** 解析连续比例尺的输入域：优先校验并使用显式 `domain`，否则从有限样本中求极值，无有效样本时回落到 `emptyFallback` */
export const numericDomain = (
  context: ScaleResolveContext,
  valid: (value: number) => boolean = () => true,
  emptyFallback: [number, number] = [0, 1],
): [number, number] => {
  if (context.domain !== undefined) {
    const [start, end] = context.domain;
    if (!isFiniteNumber(start) || !isFiniteNumber(end))
      throw new RetikzDataError(
        `continuous scale requires a finite numeric domain (got [${context.domain.join(', ')}])`,
      );
    return [start, end];
  }
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const value of context.values) {
    if (isFiniteNumber(value) && valid(value)) {
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
  }
  return minimum === Infinity ? emptyFallback : [minimum, maximum];
};

/** 读取比例尺的输出范围（显式 `range` 优先于宿主 `defaultRange`），缺失或为空时抛错 */
export const outputRange = (context: ScaleResolveContext): Array<ScaleValue> => {
  const range = context.range ?? context.defaultRange;
  if (range === undefined || range.length === 0) throw new RetikzDataError('scale requires an output range');
  return [...range];
};

/** 读取连续数值比例尺的两端有限数字输出范围，未传时默认回落到 `[0, 1]` */
export const numericRange = (context: ScaleResolveContext): [number, number] => {
  const range = context.range ?? context.defaultRange ?? [0, 1];
  if (range.length !== 2 || !isFiniteNumber(range[0]) || !isFiniteNumber(range[1]))
    throw new RetikzDataError('scale requires two finite numeric range endpoints');
  return [range[0], range[1]];
};

/** 连续与时间比例尺的字段兼容性判断：排除显式分类字段 */
export const isContinuousFieldCompatible = (fieldType: FieldMeasurementType | undefined): boolean =>
  fieldType !== FieldMeasurementType.Categorical;

/** 分类比例尺的字段兼容性判断：排除显式时间字段 */
export const isCategoryFieldCompatible = (fieldType: FieldMeasurementType | undefined): boolean =>
  fieldType !== FieldMeasurementType.Temporal;
