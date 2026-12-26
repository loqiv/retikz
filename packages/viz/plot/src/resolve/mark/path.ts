import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import type { CoordinateFrame } from '../../contract';
import { getChannelField } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotMark, IRPlotPathClosure, IRPlotPathMark } from '../../schemas';
import { PathCurve, PlotMark } from '../../schemas';

const ZERO_BASELINE = 0;

/** 解析后的路径闭合策略：静态闭合（`cycle` / `baseline`）或数据驱动的逐行堆叠基线 */
export type CanonicalPathClosure = IRPlotPathClosure | { kind: 'stack'; baselineField: string };

/** 解析路径图元的闭合策略，并在静态与编码闭合冲突时抛出错误 */
export const resolvePathClosure = (mark: IRPlotPathMark): CanonicalPathClosure | undefined => {
  const staticClosure = mark.properties?.closure;
  const baselineField = mark.encodings.closure?.baseline;
  if (staticClosure !== undefined && baselineField !== undefined) {
    throw new RetikzPlotError('plot: static properties.closure cannot be combined with encodings.closure.baseline');
  }
  return baselineField !== undefined ? { kind: 'stack', baselineField } : staticClosure;
};

/** 显式 series + color 字段并存时，校验 color 在每个 series 组内恒定（否则 fail-loud） */
const assertColorConstantWithinSeries = (rows: Array<DataRecord>, seriesField: string, colorField: string): void => {
  const colorsBySeries = new Map<unknown, Set<unknown>>();

  for (const row of rows) {
    const seriesValue = readFieldPath(row, seriesField);
    const colorValue = readFieldPath(row, colorField);
    if (colorValue === null || colorValue === undefined) continue;
    const set = colorsBySeries.get(seriesValue) ?? new Set<unknown>();
    set.add(colorValue);
    colorsBySeries.set(seriesValue, set);
  }

  for (const [seriesValue, colors] of colorsBySeries) {
    if (colors.size > 1) {
      throw new RetikzPlotError(
        `plot: color field "${colorField}" is not constant within series "${String(seriesValue)}"; color must be constant per series, or split by color instead of setting series`,
      );
    }
  }
};

/** 确定当前坐标帧下次角色缺省的路径闭合基线值（含零取 0，否则取距 0 更近的定义域端点） */
export const resolveDefaultPathBaseline = (frame: CoordinateFrame): number => {
  if (frame.roles.length < 2) return ZERO_BASELINE;
  const secondaryScale = frame.roleScales?.[frame.roles[1]];
  if (secondaryScale === undefined) return ZERO_BASELINE;

  const numericDomain = secondaryScale
    .domain()
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (numericDomain.length < 2) return ZERO_BASELINE;

  const min = Math.min(...numericDomain);
  const max = Math.max(...numericDomain);
  if (min <= ZERO_BASELINE && max >= ZERO_BASELINE) return ZERO_BASELINE;

  return Math.abs(min - ZERO_BASELINE) <= Math.abs(max - ZERO_BASELINE) ? min : max;
};

/** 解析当前坐标帧下生效的曲线类型；坐标系不支持轴单调曲线时回落为 `linear` */
export const resolvePathCurve = (curve: PathCurve | undefined, frame: CoordinateFrame): PathCurve => {
  if (frame.supportsAxisMonotoneCurve === false && (curve === PathCurve.MonotoneX || curve === PathCurve.MonotoneY)) {
    return PathCurve.Linear;
  }

  return curve ?? PathCurve.Linear;
};

/** 解析路径图元的有效系列分组字段（显式 series 优先，否则隐式按 color 分组）；显式 series 与 color 并存且组内颜色不恒定时抛出错误 */
export const resolvePathSeriesField = (mark: IRPlotMark, rows: Array<DataRecord>): string | undefined => {
  if (mark.type !== PlotMark.Path) return undefined;

  const colorField = mark.encodings.color === undefined ? undefined : getChannelField(mark.encodings.color);
  if (mark.encodings.series) {
    if (colorField && colorField !== mark.encodings.series)
      assertColorConstantWithinSeries(rows, mark.encodings.series, colorField);
    return mark.encodings.series;
  }

  return colorField;
};
