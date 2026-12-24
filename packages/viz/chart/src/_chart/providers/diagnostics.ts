import { RetikzDataError } from '@retikz/data';
import { isJsonStructurallyEqual, isRecord } from '@retikz/foundation';
import type { JsonValue } from '@retikz/foundation';

import { RetikzChartError, RetikzChartErrorCode } from '../../error';
import type { IRChartSource } from '../schemas';

/** 在 Chart Source 中定位导致回归拟合失败的参数路径并包装为 `RetikzChartError`；未命中时原样返回原始异常 */
export const contextualizeChartFailure = (source: IRChartSource, cause: unknown): unknown => {
  let current = cause;

  while (current instanceof Error) {
    if (current instanceof RetikzDataError && current.details.regressionMethod !== undefined) {
      const method = current.details.regressionMethod;

      const find = (value: JsonValue, path: Array<string | number>): Array<string | number> | undefined => {
        if (value === null || typeof value !== 'object') return undefined;
        if (isRecord(value) && value.kind === method.kind && isJsonStructurallyEqual(value, method)) return path;

        for (const [key, child] of Object.entries(value)) {
          const result = find(child, [...path, Array.isArray(value) ? Number(key) : key]);
          if (result !== undefined) return result;
        }

        return undefined;
      };

      const path = find(source.recipe as JsonValue, ['recipe']);
      if (path !== undefined)
        return new RetikzChartError({
          code: RetikzChartErrorCode.ResolveInputInvalid,
          message: `Chart regression failed at ${path.join('.')}`,
          details: { path },
          cause,
        });

      return cause;
    }

    current = current.cause;
  }

  return cause;
};
