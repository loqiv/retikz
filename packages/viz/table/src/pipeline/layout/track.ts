import { computeTableTracks } from './track-computation';
import { assertFiniteNonnegative, assertTableTrackSize } from './track-validation';
import type { InputTableTrackSizing } from './types';

/**
 * 校验轨道间距与静态轨道约束后，求解各规范轨道的最终尺寸
 * @param input 规范轨道尺寸、内容贡献、轨道间距与可选可用空间
 * @returns 已冻结的逐轨道尺寸数组
 * @throws {RetikzTableError} 当间距、轨道约束、贡献下标或可用空间非法时抛出
 */
export const solveTableTracks = (input: InputTableTrackSizing): ReadonlyArray<number> => {
  assertFiniteNonnegative(input.gap, 'gap');
  input.tracks.forEach(assertTableTrackSize);
  return computeTableTracks(input);
};
