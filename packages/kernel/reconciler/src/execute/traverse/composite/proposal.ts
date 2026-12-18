import type { CompileOccurrenceLocator, LayoutAxisProposal, LayoutProposal } from '@retikz/core';
import {
  naturalLayoutProposal,
  LayoutAxisProposalKind,
  createContractViolationError,
  isContractViolationError,
} from '@retikz/core';
import type { BoundsRect } from '@retikz/math';

import { formatCompileOccurrence } from '../../shared';

/** 把负零规范化为稳定的正零 */
const canonicalizeZero = (value: number): number => (Object.is(value, -0) ? 0 : value);

/** 创建带 composite occurrence 的非法 proposal 错误 */
const invalidProposal = (compositeKey: string, occurrence: CompileOccurrenceLocator, detail: string): never => {
  throw createContractViolationError(
    `Composite '${compositeKey}' at ${formatCompileOccurrence(occurrence)} called layoutChild with an invalid proposal; ${detail}.`,
  );
};

/** 校验并规范化有限非负数 */
const finiteNonNegative = (
  value: number,
  field: string,
  compositeKey: string,
  occurrence: CompileOccurrenceLocator,
): number => {
  if (!Number.isFinite(value) || value < 0) {
    return invalidProposal(compositeKey, occurrence, `${field} must be finite and non-negative`);
  }

  return canonicalizeZero(value);
};

/** 校验数值不变量并脱离、冻结单轴 proposal */
const cloneLayoutAxisProposal = (
  axis: LayoutAxisProposal,
  axisName: 'x' | 'y',
  compositeKey: string,
  occurrence: CompileOccurrenceLocator,
): LayoutAxisProposal => {
  const { kind } = axis;
  if (kind === LayoutAxisProposalKind.Intrinsic) {
    const { mode } = axis;
    if (!Object.is(mode, 'minimum') && !Object.is(mode, 'natural'))
      return invalidProposal(compositeKey, occurrence, 'unknown intrinsic mode');
    return Object.freeze({ kind, mode });
  }
  if (kind === LayoutAxisProposalKind.Range) {
    const min = finiteNonNegative(axis.min, `${axisName}.min`, compositeKey, occurrence);
    const upper = axis.max;
    const max = upper === undefined ? undefined : finiteNonNegative(upper, `${axisName}.max`, compositeKey, occurrence);
    if (max !== undefined && min > max) {
      return invalidProposal(compositeKey, occurrence, `${axisName}.min must not exceed ${axisName}.max`);
    }
    return Object.freeze({ kind, min, ...(max === undefined ? {} : { max }) });
  }
  if (!Object.is(kind, 'exact')) return invalidProposal(compositeKey, occurrence, 'unknown proposal kind');
  return Object.freeze({
    kind,
    value: finiteNonNegative(axis.value, `${axisName}.value`, compositeKey, occurrence),
  });
};

/** 校验数值、脱离并冻结已类型化的双轴 proposal */
export const cloneLayoutProposal = (
  proposal: LayoutProposal,
  compositeKey: string,
  occurrence: CompileOccurrenceLocator,
): LayoutProposal => {
  if (proposal === naturalLayoutProposal) return proposal;
  try {
    return Object.freeze({
      x: cloneLayoutAxisProposal(proposal.x, 'x', compositeKey, occurrence),
      y: cloneLayoutAxisProposal(proposal.y, 'y', compositeKey, occurrence),
    });
  } catch (cause) {
    if (isContractViolationError(cause)) throw cause;
    return invalidProposal(compositeKey, occurrence, 'proposal validation failed');
  }
};

/** 按真实单轴 allocation 贡献解析提案槽位 */
export const calculateLayoutAxisSlotSize = (actual: number, axis: LayoutAxisProposal): number => {
  if (axis.kind === LayoutAxisProposalKind.Exact) return axis.value;
  if (axis.kind === LayoutAxisProposalKind.Range) {
    const upperBounded = axis.max === undefined ? actual : Math.min(axis.max, actual);
    return canonicalizeZero(Math.max(axis.min, upperBounded));
  }

  return canonicalizeZero(actual);
};

/** 按真实 allocation contribution 与 proposal 解析无原点 slot */
export const calculateLayoutSlotSize = (
  allocationBounds: Readonly<BoundsRect>,
  proposal: LayoutProposal,
): Readonly<{ width: number; height: number }> =>
  Object.freeze({
    width: calculateLayoutAxisSlotSize(allocationBounds.width, proposal.x),
    height: calculateLayoutAxisSlotSize(allocationBounds.height, proposal.y),
  });
