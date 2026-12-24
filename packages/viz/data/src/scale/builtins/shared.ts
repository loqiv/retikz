import { isFiniteNumber } from '@retikz/math';
import type { NumericRange } from '@retikz/math';
import { boolean, strictObject } from 'zod';

import { RetikzDataError } from '../../error';
import type { ScaleResolveContext, ScaleValue } from '../contract';

/** 连续比例尺（数值与渐变）共用的实例参数 Schema（`nice` 与 `clamp`） */
export const continuousParamsSchema = strictObject({
  nice: boolean()
    .default(false)
    .describe(
      'Round the input domain endpoints to convenient ticks; false leaves them unchanged. Independent of clamping.',
    ),
  clamp: boolean()
    .default(false)
    .describe('Limit out-of-domain inputs to the nearest endpoint. Does not round or extend the domain.'),
});

/** 解析连续比例尺的输入域：优先校验并使用显式 `domain`，否则从有限样本中求极值，无有效样本时回落到 `emptyFallback` */
export const resolveNumericDomain = (
  context: ScaleResolveContext,
  valid: (value: number) => boolean = () => true,
  emptyFallback: NumericRange = [0, 1],
): NumericRange => {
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

/**
 * 解析比例尺的输出范围（显式 `range` 优先于宿主 `defaultRange`），缺失或为空时抛错
 * @param context 比例尺解析上下文
 * @param options.applyReverse 是否按 `context.reverse` 反转序列，默认为 `true`
 */
export const resolveOutputRange = (
  context: ScaleResolveContext,
  options?: { applyReverse?: boolean },
): Array<ScaleValue> => {
  const range = context.range ?? context.defaultRange;
  if (range === undefined || range.length === 0) throw new RetikzDataError('scale requires an output range');
  const resolved = [...range];
  return (options?.applyReverse ?? true) && context.reverse === true ? resolved.reverse() : resolved;
};

/** 解析连续数值比例尺的两端有限数字输出范围，未传时默认回落到 `[0, 1]`，`reverse: true` 时反转两端 */
export const resolveNumericRange = (context: ScaleResolveContext): NumericRange => {
  const range = context.range ?? context.defaultRange ?? [0, 1];
  if (range.length !== 2 || !isFiniteNumber(range[0]) || !isFiniteNumber(range[1]))
    throw new RetikzDataError('scale requires two finite numeric range endpoints');
  return context.reverse === true ? [range[1], range[0]] : [range[0], range[1]];
};
