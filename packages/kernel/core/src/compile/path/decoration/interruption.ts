import { curveMetrics, isFinitePoint } from '@retikz/math';

import type { PathCommand } from '../../../contract';
import { RetikzCoreError, RetikzCoreErrorCode } from '../../../error';
import type { IRPosition } from '../../../schemas';
import type { PathCommandOccurrence, PathMetrics, PathInterruptionLabel } from '../geometry';
import { roundPoint, samplePathOccurrence, sliceOccurrenceCommand } from '../geometry';

const DISTANCE_EPSILON = 1e-7;

/** 合并后的断口区间 */
export type PathInterruptionInterval = {
  /** 断口所属子路径 */
  subPathIndex: number;
  /** 断口起点的全局逻辑距离 */
  start: number;
  /** 断口终点的全局逻辑距离 */
  end: number;
};

/** 断口不得覆盖的逻辑路径范围 */
export type PathInterruptionProtectedRange = {
  /** 保护范围所属子路径 */
  subPathIndex: number;
  /** 保护范围的逻辑起点 */
  start: number;
  /** 保护范围的逻辑终点 */
  end: number;
};

/** 切分后保留原命令类型的可见路径片段 */
export type PathCommandFragment = {
  /** 片段的结构化命令 */
  commands: Array<PathCommand>;
  /** 片段在逻辑路径中的可见起点距离 */
  logicalStart: number;
  /** 片段包含原路径首条绘制命令的逻辑起点 */
  hasPathStart: boolean;
  /** 片段包含原路径最后一条非零长度命令的逻辑终点 */
  hasPathEnd: boolean;
};

/** 根据标签的视觉边界计算并合并路径断口 */
export const buildPathInterruptionIntervals = (
  labels: ReadonlyArray<PathInterruptionLabel>,
  strokeWidth: number,
  protectedRanges: ReadonlyArray<PathInterruptionProtectedRange> = [],
): Array<PathInterruptionInterval> => {
  const intervals: Array<PathInterruptionInterval> = [];

  for (const label of labels) {
    const { sample, visualBoundsPoints, gap } = label;
    if (
      !Number.isFinite(sample.logicalDistance) ||
      !isFinitePoint(sample.sample.point) ||
      !isFinitePoint(sample.sample.tangent) ||
      !Number.isFinite(strokeWidth) ||
      !Number.isFinite(gap) ||
      visualBoundsPoints.length === 0
    ) {
      throw new RetikzCoreError(
        RetikzCoreErrorCode.Compile,
        'Cannot determine finite path label interruption geometry.',
      );
    }

    const tangent = sample.sample.tangent;
    let minimumProjection = Infinity;
    let maximumProjection = -Infinity;

    for (const point of visualBoundsPoints) {
      if (!isFinitePoint(point)) {
        throw new RetikzCoreError(
          RetikzCoreErrorCode.Compile,
          'Cannot determine finite path label interruption geometry.',
        );
      }

      const projection =
        (point[0] - sample.sample.point[0]) * tangent[0] + (point[1] - sample.sample.point[1]) * tangent[1];
      minimumProjection = Math.min(minimumProjection, projection);
      maximumProjection = Math.max(maximumProjection, projection);
    }

    const clearance = Math.max(0, strokeWidth) / 2 + gap;
    const start = Math.max(
      sample.occurrence.subPathLogicalStart,
      sample.logicalDistance + minimumProjection - clearance,
    );
    const end = Math.min(sample.occurrence.subPathLogicalEnd, sample.logicalDistance + maximumProjection + clearance);
    let intervalParts: Array<{ start: number; end: number }> = [{ start, end }];

    for (const protectedRange of protectedRanges) {
      if (protectedRange.subPathIndex !== sample.occurrence.subPathIndex) continue;

      intervalParts = intervalParts.flatMap(interval => {
        if (
          protectedRange.end <= interval.start + DISTANCE_EPSILON ||
          protectedRange.start >= interval.end - DISTANCE_EPSILON
        ) {
          return [interval];
        }

        const parts: Array<{ start: number; end: number }> = [];
        if (interval.start < protectedRange.start - DISTANCE_EPSILON) {
          parts.push({ start: interval.start, end: Math.min(interval.end, protectedRange.start) });
        }

        if (interval.end > protectedRange.end + DISTANCE_EPSILON) {
          parts.push({ start: Math.max(interval.start, protectedRange.end), end: interval.end });
        }

        return parts;
      });
    }

    for (const interval of intervalParts) {
      if (interval.end - interval.start > DISTANCE_EPSILON) {
        intervals.push({ subPathIndex: sample.occurrence.subPathIndex, start: interval.start, end: interval.end });
      }
    }
  }

  intervals.sort((left, right) => left.subPathIndex - right.subPathIndex || left.start - right.start);
  const merged: Array<PathInterruptionInterval> = [];

  for (const interval of intervals) {
    const previous = merged.at(-1);
    if (
      previous !== undefined &&
      previous.subPathIndex === interval.subPathIndex &&
      interval.start <= previous.end + DISTANCE_EPSILON
    ) {
      previous.end = Math.max(previous.end, interval.end);
    } else {
      merged.push(interval);
    }
  }

  return merged;
};

const visibleRangesForOccurrence = (
  occurrence: PathCommandOccurrence,
  intervals: ReadonlyArray<PathInterruptionInterval>,
  firstIntervalIndex: number,
): Array<{ start: number; end: number }> => {
  const ranges: Array<{ start: number; end: number }> = [];
  let cursor = occurrence.logicalStart;

  for (let index = firstIntervalIndex; index < intervals.length; index++) {
    const interval = intervals[index];
    if (interval.end <= cursor + DISTANCE_EPSILON) continue;
    if (interval.start >= occurrence.logicalEnd - DISTANCE_EPSILON) break;
    if (interval.start > cursor + DISTANCE_EPSILON) {
      ranges.push({ start: cursor, end: Math.min(interval.start, occurrence.logicalEnd) });
    }

    cursor = Math.max(cursor, interval.end);
    if (cursor >= occurrence.logicalEnd - DISTANCE_EPSILON) break;
  }

  if (cursor < occurrence.logicalEnd - DISTANCE_EPSILON) ranges.push({ start: cursor, end: occurrence.logicalEnd });

  return ranges;
};

/** 按合并后的断口区间切分路径，保留各段的命令类型 */
export const splitPathAtInterruptions = (
  geometry: PathMetrics,
  intervals: ReadonlyArray<PathInterruptionInterval>,
  round: (value: number) => number,
): Array<PathCommandFragment> => {
  if (intervals.length === 0) return [];

  const intervalsBySubPath = new Map<number, Array<PathInterruptionInterval>>();

  for (const interval of intervals) {
    const current = intervalsBySubPath.get(interval.subPathIndex) ?? [];
    current.push(interval);
    intervalsBySubPath.set(interval.subPathIndex, current);
  }

  const fragments: Array<PathCommandFragment> = [];
  const firstDrawableCommandIndex = geometry.occurrences[0]?.commandIndex;
  const lastSubPath = geometry.occurrences.at(-1)?.subPathIndex;
  const lastDrawableCommandIndex = geometry.occurrences.findLast(
    item => item.subPathIndex === lastSubPath && item.logicalEnd > item.logicalStart,
  )?.commandIndex;
  type OpenPathFragment = {
    subPathIndex: number;
    commands: Array<PathCommand>;
    logicalStart: number;
    lastPoint: IRPosition;
    hasPathStart: boolean;
    hasPathEnd: boolean;
  };
  let current: OpenPathFragment | undefined;

  const finishCurrentFragment = (): void => {
    if (current !== undefined && current.commands.length > 1) {
      fragments.push({
        commands: current.commands,
        logicalStart: current.logicalStart,
        hasPathStart: current.hasPathStart,
        hasPathEnd: current.hasPathEnd,
      });
    }

    current = undefined;
  };

  // ⚡occurrence 与合并断口按逻辑距离有序，跨过的断口无需从头扫描
  let activeSubPathIndex = -1;
  let firstIntervalIndex = 0;
  for (const occurrence of geometry.occurrences) {
    const subPathIntervals = intervalsBySubPath.get(occurrence.subPathIndex) ?? [];
    const subPathIsInterrupted = subPathIntervals.length > 0;
    if (activeSubPathIndex !== occurrence.subPathIndex) {
      activeSubPathIndex = occurrence.subPathIndex;
      firstIntervalIndex = 0;
    }
    while (
      firstIntervalIndex < subPathIntervals.length &&
      subPathIntervals[firstIntervalIndex].end <= occurrence.logicalStart + DISTANCE_EPSILON
    )
      firstIntervalIndex++;
    const visibleRanges = visibleRangesForOccurrence(occurrence, subPathIntervals, firstIntervalIndex);
    if (visibleRanges.length === 0) {
      finishCurrentFragment();
      continue;
    }

    for (const range of visibleRanges) {
      const fromDistance = range.start - occurrence.logicalStart;
      const toDistance = range.end - occurrence.logicalStart;
      const fromParameter = curveMetrics.parameterAt(occurrence.metrics, fromDistance);
      const toParameter = curveMetrics.parameterAt(occurrence.metrics, toDistance);
      const startPoint = samplePathOccurrence(occurrence, fromParameter).point;
      const endPoint = samplePathOccurrence(occurrence, toParameter).point;
      let fragment: OpenPathFragment;
      if (
        current !== undefined &&
        current.subPathIndex === occurrence.subPathIndex &&
        Math.abs(range.start - occurrence.logicalStart) <= DISTANCE_EPSILON &&
        Math.abs(current.lastPoint[0] - startPoint[0]) <= DISTANCE_EPSILON &&
        Math.abs(current.lastPoint[1] - startPoint[1]) <= DISTANCE_EPSILON
      ) {
        fragment = current;
      } else {
        finishCurrentFragment();
        fragment = {
          subPathIndex: occurrence.subPathIndex,
          commands: [{ kind: 'move', to: roundPoint(startPoint, round) }],
          logicalStart: range.start,
          lastPoint: startPoint,
          hasPathStart: false,
          hasPathEnd: false,
        };
        current = fragment;
      }

      if (
        occurrence.command.kind === 'close' &&
        !subPathIsInterrupted &&
        fromParameter <= DISTANCE_EPSILON &&
        toParameter >= 1 - DISTANCE_EPSILON
      ) {
        fragment.commands.push({ kind: 'close' });
      } else {
        fragment.commands.push(sliceOccurrenceCommand(occurrence, fromParameter, toParameter, round));
      }

      fragment.lastPoint = endPoint;
      if (occurrence.commandIndex === firstDrawableCommandIndex && fromParameter <= DISTANCE_EPSILON) {
        fragment.hasPathStart = true;
      }

      if (occurrence.commandIndex === lastDrawableCommandIndex && toParameter >= 1 - DISTANCE_EPSILON) {
        fragment.hasPathEnd = true;
      }
    }

    if (Math.abs(occurrence.logicalEnd - occurrence.subPathLogicalEnd) <= DISTANCE_EPSILON) finishCurrentFragment();
  }

  finishCurrentFragment();

  return fragments;
};
