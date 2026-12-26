import type {
  CompileOccurrenceLocator,
  LayoutAlignmentGuide,
  LayoutContribution,
  LayoutMeasurementAxis,
  LayoutProposal,
} from '@retikz/core';
import { canonicalizeBoundsRect, mergeLayoutBounds, createContractViolationError } from '@retikz/core';
import { isRecord } from '@retikz/foundation';
import type { AxisAlignedBounds, BoundsRect } from '@retikz/math';
import { boundsToRect, isFiniteNumber } from '@retikz/math';

import { formatCompileOccurrence } from '../../shared';
import type { SubtreeCompilation } from '../subtree';
import { calculateLayoutAxisSlotSize } from './proposal';

const ALLOCATION_BOUNDS_KEYS: ReadonlySet<string> = new Set(['x', 'y', 'width', 'height']);

/** 校验并复制组件返回的对齐参考线 */
export const snapshotAlignmentGuides = (
  guides: ReadonlyArray<LayoutAlignmentGuide>,
  ownerLabel: string,
): ReadonlyArray<LayoutAlignmentGuide> => {
  const keys = new Set<string>();
  const snapshot: Array<LayoutAlignmentGuide> = [];
  const guideCount = guides.length;

  for (let index = 0; index < guideCount; index += 1) {
    const { name, dimension, position } = guides[index];
    if (!Number.isFinite(position)) {
      throw createContractViolationError(
        `${ownerLabel} returned invalid alignment guide position at index ${index}; expected finite number`,
      );
    }

    const key = `${dimension}\u0000${name}`;
    if (keys.has(key)) {
      throw createContractViolationError(`${ownerLabel} returned duplicate alignment guide '${dimension}:${name}'`);
    }

    keys.add(key);
    snapshot.push(Object.freeze({ name, dimension, position }));
  }

  return Object.freeze(snapshot);
};

/** 从真实边界提取指定轴，不补齐未查询的尺寸 */
export const contributionOfBounds = (
  axis: LayoutMeasurementAxis,
  bounds: Pick<BoundsRect, 'width' | 'height'>,
): LayoutContribution =>
  axis === 'x'
    ? { axis, width: bounds.width }
    : axis === 'y'
      ? { axis, height: bounds.height }
      : { axis, width: bounds.width, height: bounds.height };

/** 共享既有单轴槽位语义，隔离并冻结可缓存贡献 */
export const projectContribution = (contribution: LayoutContribution, proposal: LayoutProposal): LayoutContribution => {
  switch (contribution.axis) {
    case 'x':
      return Object.freeze({ axis: 'x', width: calculateLayoutAxisSlotSize(contribution.width, proposal.x) });
    case 'y':
      return Object.freeze({ axis: 'y', height: calculateLayoutAxisSlotSize(contribution.height, proposal.y) });
    default:
      return Object.freeze({
        axis: 'both',
        width: calculateLayoutAxisSlotSize(contribution.width, proposal.x),
        height: calculateLayoutAxisSlotSize(contribution.height, proposal.y),
      });
  }
};

/** 汇总对父布局可见的分配贡献；空内容保留零尺寸边界 */
export const boundsRectOf = (result: SubtreeCompilation): BoundsRect => {
  let allocation: AxisAlignedBounds | undefined;
  for (const contribution of result.layout.allocations) {
    if (contribution.shouldSkipAllocation !== true)
      allocation = mergeLayoutBounds(allocation, contribution.boundsPoints);
  }
  return canonicalizeBoundsRect(
    allocation === undefined ? { x: 0, y: 0, width: 0, height: 0 } : boundsToRect(allocation),
  );
};

/** 校验并隔离组件声明的布局分配边界 */
export const snapshotAllocationBounds = (
  bounds: BoundsRect,
  compositeKey: string,
  occurrence: CompileOccurrenceLocator,
): BoundsRect => {
  if (!isRecord(bounds)) {
    throw createContractViolationError(
      `Composite '${compositeKey}' at ${formatCompileOccurrence(occurrence)} returned an invalid allocationBounds.`,
    );
  }

  for (const key of Object.keys(bounds)) {
    if (!ALLOCATION_BOUNDS_KEYS.has(key)) {
      throw createContractViolationError(
        `Composite '${compositeKey}' at ${formatCompileOccurrence(occurrence)} returned invalid allocationBounds; unsupported key '${key}'.`,
      );
    }
  }

  const { x, y, width, height } = bounds;
  if (
    !isFiniteNumber(x) ||
    !isFiniteNumber(y) ||
    !isFiniteNumber(width) ||
    !isFiniteNumber(height) ||
    width < 0 ||
    height < 0
  ) {
    throw createContractViolationError(
      `Composite '${compositeKey}' at ${formatCompileOccurrence(occurrence)} returned invalid allocationBounds; x/y must be finite and width/height must be finite non-negative numbers.`,
    );
  }

  const right = x + width;
  const bottom = y + height;
  if (!Number.isFinite(right) || !Number.isFinite(bottom)) {
    throw createContractViolationError(
      `Composite '${compositeKey}' at ${formatCompileOccurrence(occurrence)} returned invalid allocationBounds; derived edges must remain finite.`,
    );
  }

  return Object.freeze(canonicalizeBoundsRect({ x, y, width, height }));
};
