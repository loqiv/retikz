import { LayoutDistribution } from './constants';
import {
  compensatedLayoutSum,
  distributeWeightedLayoutSizes,
  layoutEpsilon,
  calculateSpaceDistribution,
} from './distribution';
import type { IRLayoutTrackSize } from './schema';

/** 作用于单个或多个连续轨道的内容尺寸约束 */
export type LayoutTrackConstraint = {
  /** 受约束的首条轨道零基索引 */
  start: number;
  /** 共同承载该约束的连续轨道数量 */
  span: number;
  /** 跨轨道内容要求的最小尺寸 */
  minimum: number;
  /** 跨轨道内容要求的自然尺寸 */
  natural: number;
};

/** 单轴轨道计算结果，包含固有尺寸轮廓与最终空间分布 */
export type LayoutTrackMetrics = {
  /** 每条轨道的最小内容尺寸轮廓，保持轨道顺序 */
  minimumProfile: Array<number>;
  /** 每条轨道的自然内容尺寸轮廓，保持轨道顺序 */
  naturalProfile: Array<number>;
  /** 空间分配完成后每条轨道的最终尺寸 */
  sizes: Array<number>;
  /** 第一条轨道之前的起始分布留白 */
  leading: number;
  /** 相邻轨道之间的最终间距，包含固定间距与额外分布留白 */
  between: number;
};

/** 判断轨道本身或 `minmax` 上限是否为份额模式 */
const isFractionGrowth = (track: IRLayoutTrackSize): boolean =>
  track.kind === 'fraction' || (track.kind === 'minmax' && track.max.kind === 'fraction');

/** 读取份额轨道的剩余空间分配权重，非份额轨道返回 `0` */
const fractionFactor = (track: IRLayoutTrackSize): number =>
  track.kind === 'fraction'
    ? track.factor
    : track.kind === 'minmax' && track.max.kind === 'fraction'
      ? track.max.factor
      : 0;

/** 读取 `minmax` 轨道的固定尺寸上限并保证不低于当前尺寸，无固定上限时返回 `undefined` */
const hardMaximum = (track: IRLayoutTrackSize, current: number): number | undefined =>
  track.kind === 'minmax' && track.max.kind === 'fixed' ? Math.max(current, track.max.value) : undefined;

/** 合并起止范围相同的轨道约束（取最小与自然尺寸最大值），并按跨度升序、起点升序稳定排序 */
const aggregateConstraints = (constraints: ReadonlyArray<LayoutTrackConstraint>): Array<LayoutTrackConstraint> => {
  const aggregated = new Map<string, LayoutTrackConstraint>();

  for (const constraint of constraints) {
    const key = `${constraint.start}:${constraint.span}`;
    const previous = aggregated.get(key);
    aggregated.set(key, {
      start: constraint.start,
      span: constraint.span,
      minimum: Math.max(previous?.minimum ?? 0, constraint.minimum),
      natural: Math.max(previous?.natural ?? 0, constraint.natural),
    });
  }

  return [...aggregated.values()].sort((first, second) => first.span - second.span || first.start - second.start);
};

/** `growSelected` 的目标差额与分配策略配置 */
type GrowSelectedOptions = Readonly<{
  /** 区间需要达到的目标总尺寸 */
  target: number;
  /** 允许吸收差额的候选轨道索引列表 */
  indexes: ReadonlyArray<number>;
  /** 为 `true` 时按份额权重分配差额，否则由候选轨道均分 */
  weighted: boolean;
  /** 为 `true` 时忽略 `minmax` 的固定尺寸上限，默认为 `false` */
  ignoreHardMaximum?: boolean;
}>;

/** 将跨度目标与当前轨道总尺寸的差额分配给候选轨道并原地更新 `sizes`，返回未满足的非负剩余差额 */
const growSelected = (
  sizes: Array<number>,
  tracks: ReadonlyArray<IRLayoutTrackSize>,
  constraint: LayoutTrackConstraint,
  options: GrowSelectedOptions,
): number => {
  const { target, indexes, weighted, ignoreHardMaximum = false } = options;
  const range = sizes.slice(constraint.start, constraint.start + constraint.span);
  const current = compensatedLayoutSum(range);
  const deficit = target - current;
  if (deficit <= layoutEpsilon(target, current) || indexes.length === 0) return Math.max(0, deficit);

  const selected = indexes.map(index => ({
    base: sizes[index],
    min: sizes[index],
    ...(!ignoreHardMaximum && hardMaximum(tracks[index], sizes[index]) !== undefined
      ? { max: hardMaximum(tracks[index], sizes[index]) }
      : {}),
    weight: weighted ? fractionFactor(tracks[index]) : 1,
  }));
  const selectedCurrent = compensatedLayoutSum(selected.map(value => value.base));
  const distributed = distributeWeightedLayoutSizes(selected, selectedCurrent + deficit);
  indexes.forEach((index, position) => (sizes[index] = distributed.values[position]));
  const after = compensatedLayoutSum(sizes.slice(constraint.start, constraint.start + constraint.span));

  return Math.max(0, target - after);
};

/** 求解每条轨道的最小与自然尺寸轮廓。无有限可用空间（`finite: false`）时份额轨道在自然阶段也会吸收未满足内容差额 */
export const calculateLayoutTrackProfiles = (
  tracks: ReadonlyArray<IRLayoutTrackSize>,
  constraints: ReadonlyArray<LayoutTrackConstraint>,
  finite: boolean,
): { minimum: Array<number>; natural: Array<number> } => {
  // ⚡单项占满一条普通轨道时，直接投影同一增长规则，有上限或非单位权重时保留通用分配
  if (tracks.length === 1 && constraints.length === 1 && constraints[0].start === 0 && constraints[0].span === 1) {
    const track = tracks[0];
    const { minimum, natural } = constraints[0];
    if (
      (track.kind === 'content' || (track.kind === 'fraction' && track.factor === 1)) &&
      Number.isFinite(minimum) &&
      Number.isFinite(natural)
    ) {
      const floor = minimum > layoutEpsilon(minimum, 0) ? minimum : 0;
      const grows = track.kind === 'content' ? track.mode === 'natural' : !finite;
      const delta = natural - floor;
      const size = grows && delta > layoutEpsilon(natural, floor) ? floor + delta : floor;
      return { minimum: [floor], natural: [size] };
    }
  }
  const ordered = aggregateConstraints(constraints);
  const minimum = tracks.map(track =>
    track.kind === 'fixed' ? track.value : track.kind === 'minmax' && track.min.kind === 'fixed' ? track.min.value : 0,
  );

  for (const constraint of ordered) {
    const rangeIndexes = Array.from({ length: constraint.span }, (_, offset) => constraint.start + offset);
    const naturalMinIndexes = rangeIndexes.filter(index => {
      const track = tracks[index];
      return track.kind === 'minmax' && track.min.kind === 'content' && track.min.mode === 'natural';
    });
    growSelected(minimum, tracks, constraint, {
      target: constraint.natural,
      indexes: naturalMinIndexes,
      weighted: false,
      ignoreHardMaximum: true,
    });
    const minimumMinIndexes = rangeIndexes.filter(index => {
      const track = tracks[index];
      return track.kind === 'minmax' && track.min.kind === 'content' && track.min.mode === 'minimum';
    });
    growSelected(minimum, tracks, constraint, {
      target: constraint.minimum,
      indexes: minimumMinIndexes,
      weighted: false,
      ignoreHardMaximum: true,
    });
    const remaining = growSelected(minimum, tracks, constraint, {
      target: constraint.minimum,
      indexes: rangeIndexes.filter(index => {
        const track = tracks[index];
        return track.kind === 'content' || (track.kind === 'minmax' && track.max.kind !== 'fraction');
      }),
      weighted: false,
    });
    if (remaining > layoutEpsilon(remaining, 0)) {
      growSelected(minimum, tracks, constraint, {
        target: constraint.minimum,
        indexes: rangeIndexes.filter(index => isFractionGrowth(tracks[index])),
        weighted: true,
      });
    }
  }

  const natural = [...minimum];

  for (const constraint of ordered) {
    const rangeIndexes = Array.from({ length: constraint.span }, (_, offset) => constraint.start + offset);
    const remaining = growSelected(natural, tracks, constraint, {
      target: constraint.natural,
      indexes: rangeIndexes.filter(index => {
        const track = tracks[index];
        return (
          (track.kind === 'content' && track.mode === 'natural') ||
          (track.kind === 'minmax' && track.max.kind === 'content' && track.max.mode === 'natural')
        );
      }),
      weighted: false,
    });
    if (!finite && remaining > layoutEpsilon(remaining, 0)) {
      growSelected(natural, tracks, constraint, {
        target: constraint.natural,
        indexes: rangeIndexes.filter(index => isFractionGrowth(tracks[index])),
        weighted: true,
      });
    }
  }

  return { minimum, natural };
};

/** 在有限可用空间内采用迭代冻结算法按权重分配份额轨道尺寸，并原地更新 `sizes` */
export const applyFractionTrackSizes = (
  tracks: ReadonlyArray<IRLayoutTrackSize>,
  sizes: Array<number>,
  contentAvailable: number,
): void => {
  const fractionIndexes = tracks
    .map((track, index) => (isFractionGrowth(track) ? index : -1))
    .filter(index => index >= 0);
  const activeTrackIndexSet = new Set(fractionIndexes);

  while (activeTrackIndexSet.size > 0) {
    const fixedTotal = compensatedLayoutSum(sizes.filter((_, index) => !activeTrackIndexSet.has(index)));
    const factorTotal = compensatedLayoutSum([...activeTrackIndexSet].map(index => fractionFactor(tracks[index])));
    const unit = (contentAvailable - fixedTotal) / factorTotal;
    const frozen = [...activeTrackIndexSet].filter(
      index => sizes[index] > fractionFactor(tracks[index]) * unit + layoutEpsilon(sizes[index], unit),
    );
    if (frozen.length > 0) {
      frozen.forEach(index => activeTrackIndexSet.delete(index));
      continue;
    }

    [...activeTrackIndexSet].forEach(
      index => (sizes[index] = Math.max(sizes[index], fractionFactor(tracks[index]) * unit)),
    );
    break;
  }
};

/** 求解单轴轨道轮廓，提供 `availableSize` 时进一步执行份额分配、拉伸填充与分布留白计算，否则直接使用自然轮廓与固定间距 */
export const calculateLayoutTracks = (
  tracks: ReadonlyArray<IRLayoutTrackSize>,
  constraints: ReadonlyArray<LayoutTrackConstraint>,
  options: { gap: number; availableSize?: number; distribution: LayoutDistribution },
): LayoutTrackMetrics => {
  const profiles = calculateLayoutTrackProfiles(tracks, constraints, options.availableSize !== undefined);
  const sizes = [...profiles.natural];
  let leading = 0;
  let between = options.gap;
  if (options.availableSize !== undefined) {
    const gaps = Math.max(0, tracks.length - 1) * options.gap;
    applyFractionTrackSizes(tracks, sizes, Math.max(0, options.availableSize - gaps));
    let free = options.availableSize - gaps - compensatedLayoutSum(sizes);
    if (options.distribution === LayoutDistribution.Stretch && free > 0) {
      const eligible = tracks
        .map((track, index) =>
          track.kind !== 'fixed' && !(track.kind === 'minmax' && track.max.kind === 'fixed') ? index : -1,
        )
        .filter(index => index >= 0);
      if (eligible.length > 0) {
        const share = free / eligible.length;
        eligible.forEach((index, position) => {
          const addition = position === eligible.length - 1 ? free - share * position : share;
          sizes[index] += addition;
        });
        free = 0;
      }
    }

    const offsets = calculateSpaceDistribution(options.distribution, free, tracks.length);
    leading = offsets.leading;
    between = options.gap + offsets.between;
  }

  return {
    minimumProfile: profiles.minimum,
    naturalProfile: profiles.natural,
    sizes,
    leading,
    between,
  };
};
