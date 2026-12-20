import type { TextMeasurer, TextMetrics } from '@retikz/core';
import { guardProviderOutput } from '@retikz/core';

const snapshotMetrics = (measured: TextMetrics): TextMetrics => {
  const { width, height, ascent, descent } = measured;
  return {
    width,
    height,
    ...(ascent === undefined ? {} : { ascent }),
    ...(descent === undefined ? {} : { descent }),
  };
};

const encodeCacheNumber = (value: number): string => (Object.is(value, -0) ? '-0' : String(value));

/** 带类型与长度前缀的确定性编码，区分 `undefined`、空串、`-0`/`0` 与含 NUL/分隔符的字符串 */
const encodeCacheComponent = (value: string | number | undefined): string =>
  value === undefined ? 'u' : typeof value === 'number' ? `n${encodeCacheNumber(value)}` : `s${value.length}:${value}`;

/** 为一次编译执行缓存文字度量，子树及试算共享，下一次执行重新创建 */
export const createCachedTextMeasurer = (measureText: TextMeasurer): TextMeasurer => {
  const measurements = new Map<string, TextMetrics>();

  return (text, font, disableCache = false) => {
    if (disableCache) return measureText(text, font, true);

    const { size, family, weight, style } = font;
    const key = `${encodeCacheNumber(size)}|${encodeCacheComponent(family)}|${encodeCacheComponent(weight)}|${encodeCacheComponent(style)}|${text}`;
    let metrics = measurements.get(key);
    if (metrics === undefined) {
      const measured = measureText(text, font, false);
      metrics = guardProviderOutput('TextMeasurer', () => snapshotMetrics(measured));
      measurements.set(key, metrics);
    }

    return metrics;
  };
};
