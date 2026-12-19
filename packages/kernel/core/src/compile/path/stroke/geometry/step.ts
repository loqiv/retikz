import { isFinitePoint } from '@retikz/math';

import { RetikzCoreError, RetikzCoreErrorCode } from '../../../../error';
import type { CanonicalPathStep } from '../../../../resolve';
import type { IRPosition, IRTarget } from '../../../../schemas';
import type { StrokeLoweringContext } from '../types';
import { isStrokeTargetStep } from './utils';

const ORIGIN: IRPosition = [0, 0];

const isRelativeTarget = (target: IRTarget): target is { relative: IRPosition } | { relativeAccumulate: IRPosition } =>
  !Array.isArray(target) && ('relative' in target || 'relativeAccumulate' in target);

const resolveRelativeTarget = (
  target: { relative: IRPosition } | { relativeAccumulate: IRPosition },
  baseline: IRPosition,
  errorMessage: string,
): { point: IRPosition; accumulate: boolean } => {
  const accumulate = 'relativeAccumulate' in target;
  const offset = accumulate ? target.relativeAccumulate : target.relative;
  const point: IRPosition = [baseline[0] + offset[0], baseline[1] + offset[1]];
  if (!isFinitePoint(point)) throw new RetikzCoreError(RetikzCoreErrorCode.Compile, errorMessage);
  return { point, accumulate };
};

/** 根据当前游标基线求值延迟的相对目标，并维护后续步骤使用的基线 */
export const evaluateStrokeStep = (
  step: CanonicalPathStep,
  originalStep: CanonicalPathStep,
  index: number,
  context: Pick<StrokeLoweringContext, 'cursor' | 'targetView' | 'scopeChain'>,
): CanonicalPathStep => {
  const { cursor, targetView, scopeChain } = context;
  const baseline = cursor.relativeBaseline ?? ORIGIN;

  if (isStrokeTargetStep(step)) {
    if (isRelativeTarget(step.to)) {
      const { point, accumulate } = resolveRelativeTarget(
        step.to,
        baseline,
        'Relative target produced a non-finite endpoint.',
      );
      const resolvedStep = { ...step, to: point };
      cursor.setTargetAt(index, resolvedStep, point);
      if (accumulate) cursor.relativeBaseline = point;
      return resolvedStep;
    }

    if (step.kind !== 'axis-line') {
      const originalWasNonAccumulatingRelative =
        'to' in originalStep && !Array.isArray(originalStep.to) && 'relative' in originalStep.to;
      if (!originalWasNonAccumulatingRelative) {
        const absoluteAnchor = cursor.anchorAt(index);
        if (absoluteAnchor) cursor.relativeBaseline = absoluteAnchor;
      }
    }
    return step;
  }

  if (step.kind === 'arc') {
    if (step.center !== undefined && isRelativeTarget(step.center)) {
      const { point } = resolveRelativeTarget(
        step.center,
        baseline,
        'Arc relative center target produced a non-finite coordinate.',
      );
      return { ...step, center: point };
    }
    return step;
  }

  if (step.kind === 'rectangle') {
    let from = step.from;
    let to = step.to;
    if (isRelativeTarget(from)) {
      from = resolveRelativeTarget(
        from,
        baseline,
        'Rectangle relative from target produced a non-finite coordinate.',
      ).point;
    }
    if (isRelativeTarget(to)) {
      to = resolveRelativeTarget(to, baseline, 'Rectangle relative to target produced a non-finite coordinate.').point;
    }
    return from === step.from && to === step.to ? step : { ...step, from, to };
  }

  if (step.kind === 'smooth') {
    let smoothBaseline: IRPosition = baseline;
    let changed = false;
    const points: Array<IRTarget> = [];

    for (const pointTarget of step.points) {
      if (isRelativeTarget(pointTarget)) {
        const { point, accumulate } = resolveRelativeTarget(
          pointTarget,
          smoothBaseline,
          accumulateMessage(pointTarget),
        );
        points.push(point);
        if (accumulate) smoothBaseline = point;
        changed = true;
        continue;
      }

      const resolved = targetView.pointOfTarget(pointTarget, scopeChain);
      points.push(pointTarget);
      if (resolved) smoothBaseline = resolved;
    }

    cursor.relativeBaseline = smoothBaseline;
    return changed ? { ...step, points } : step;
  }

  return step;
};

const accumulateMessage = (target: { relative: IRPosition } | { relativeAccumulate: IRPosition }): string =>
  'relativeAccumulate' in target
    ? 'Smooth relativeAccumulate target produced a non-finite endpoint.'
    : 'Smooth relative target produced a non-finite endpoint.';
