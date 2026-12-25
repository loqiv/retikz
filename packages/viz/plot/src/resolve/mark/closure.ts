import { RetikzPlotError } from '../../error';
import type { IRPlotPathClosure, IRPlotPathMark } from '../../schemas';

/** 解析后的路径闭合策略：静态闭合（`cycle` / `baseline`）或数据驱动的逐行堆叠基线 */
export type CanonicalPathClosure = IRPlotPathClosure | { kind: 'stack'; baselineField: string };

/** 解析路径图元的闭合策略，并在静态与编码闭合冲突时抛出错误 */
export const resolvePathClosure = (mark: IRPlotPathMark): CanonicalPathClosure | undefined => {
  const staticClosure = mark.properties?.closure;
  const baselineField = mark.encodings.closure?.baseline;
  if (staticClosure !== undefined && baselineField !== undefined) {
    throw new RetikzPlotError('plot: static properties.closure cannot be combined with encodings.closure.baseline');
  }
  if (baselineField !== undefined) return { kind: 'stack', baselineField };
  return staticClosure;
};
