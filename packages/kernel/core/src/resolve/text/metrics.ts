import type { TextMetrics } from '../../contract';
import { createContractViolationError } from '../diagnostics';
import { guardProviderOutput } from '../provider';
import type { CanonicalTextMetrics } from './types';

/** 校验并规范化单次文字度量结果 */
export const resolveTextMetrics = (metrics: TextMetrics): CanonicalTextMetrics =>
  guardProviderOutput('resolveTextMetrics', () => {
    const { width, height, ascent: measuredAscent, descent: measuredDescent } = metrics;

    const assertMetric = (name: keyof TextMetrics, value: number): void => {
      if (!Number.isFinite(value) || value < 0) {
        throw createContractViolationError(
          `resolveTextMetrics: invalid ${name} '${String(value)}'; must be a non-negative finite number`,
        );
      }
    };

    assertMetric('width', width);
    assertMetric('height', height);
    if (measuredAscent !== undefined) assertMetric('ascent', measuredAscent);
    if (measuredDescent !== undefined) assertMetric('descent', measuredDescent);

    let ascent: number;
    let descent: number;
    if (measuredAscent !== undefined && measuredDescent !== undefined) {
      const measuredVerticalSpan = measuredAscent + measuredDescent;
      if (!Number.isFinite(measuredVerticalSpan)) {
        throw createContractViolationError(
          `resolveTextMetrics: invalid ascent/descent sum '${measuredVerticalSpan}'; must be a non-negative finite number`,
        );
      }

      const visualHeight = Math.max(height, measuredVerticalSpan);
      const leadingHalf = (visualHeight - measuredVerticalSpan) / 2;
      ascent = measuredAscent + leadingHalf;
      descent = measuredDescent + leadingHalf;
    } else if (measuredAscent !== undefined) {
      const visualHeight = Math.max(height, measuredAscent);
      ascent = measuredAscent;
      descent = visualHeight - measuredAscent;
    } else if (measuredDescent !== undefined) {
      const visualHeight = Math.max(height, measuredDescent);
      ascent = visualHeight - measuredDescent;
      descent = measuredDescent;
    } else {
      ascent = height / 2;
      descent = height / 2;
    }

    return {
      width,
      height: ascent + descent,
      ascent,
      descent,
    };
  });
