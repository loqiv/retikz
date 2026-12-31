import type { IRDataScalarValue } from '@retikz/data';

import type { TickSet } from '../../contract';

/** 纯数值刻度抽样参数（由上层从 Source IR 解析默认后传入） */
export type AxisTickDensitySampleOptions = Readonly<{
  maxCount?: number;
  minGap?: number;
  preserveEnds: boolean;
}>;

/** 从 `0..count-1` 中确定性均匀选取不超过 `maxCount` 个升序下标 */
export const sampleUniformIndices = (count: number, maxCount: number, preserveEnds: boolean): Array<number> => {
  if (count <= 0) return [];
  if (count <= maxCount) return Array.from({ length: count }, (_unused, index) => index);
  if (maxCount === 1) return [0];
  if (!preserveEnds) {
    const step = Math.ceil(count / maxCount);
    const out: Array<number> = [];
    for (let index = 0; index < count && out.length < maxCount; index += step) {
      out.push(index);
    }
    return out;
  }

  const picked = new Set<number>([0, count - 1]);
  const slots = maxCount - 1;
  for (let slot = 1; slot < slots; slot += 1) {
    picked.add(Math.round((slot * (count - 1)) / slots));
  }
  return [...picked].sort((a, b) => a - b).slice(0, maxCount);
};

/** 按纯数值最小间隔与上限策略确定性抽样刻度集（零 Source IR 默认值依赖） */
export const sampleTicksByDensity = (
  ticks: TickSet,
  options: AxisTickDensitySampleOptions,
  coordinate: (value: IRDataScalarValue) => number,
): TickSet => {
  if (ticks.values.length <= 1) return ticks;

  let indices = ticks.values.map((_, index) => index);
  if (options.minGap !== undefined) {
    const kept: Array<number> = [];

    for (const index of indices) {
      if (kept.length === 0) {
        kept.push(index);
        continue;
      }

      const previous = coordinate(ticks.values[kept[kept.length - 1]]);
      const current = coordinate(ticks.values[index]);
      if (!Number.isFinite(previous) || !Number.isFinite(current) || Math.abs(current - previous) >= options.minGap) {
        kept.push(index);
      }
    }

    if (options.preserveEnds && kept[kept.length - 1] !== indices[indices.length - 1]) {
      kept.push(indices[indices.length - 1]);
    }
    indices = kept;
  }

  if (options.maxCount !== undefined && indices.length > options.maxCount) {
    const sampledPositions = sampleUniformIndices(indices.length, options.maxCount, options.preserveEnds);
    indices = sampledPositions.map(position => indices[position]);
  }

  return {
    values: indices.map(index => ticks.values[index]),
    labels: indices.map(index => ticks.labels[index]),
  };
};
