import type { DataRecord } from '@retikz/data';
import { readFieldPath } from '@retikz/data';

import { getChannelField } from '../../contract';
import { RetikzPlotError } from '../../error';
import type { IRPlotMark, IRPlotPathMark, IRPlotPositionBinding } from '../../schemas';
import { PlotMark } from '../../schemas';
import { DimensionRole } from '../../shared';

/** 解析后的路径基线闭合配置（目标坐标角色与位置绑定） */
export type CanonicalPathBaseline = Readonly<{
  role: typeof DimensionRole.X | typeof DimensionRole.Y;
  binding: IRPlotPositionBinding;
}>;

/** 解析路径图元的回程基线编码（`y` 或 `x` 角色及其位置绑定） */
export const resolvePathBaseline = (mark: IRPlotPathMark): CanonicalPathBaseline | undefined => {
  const baseline = mark.encodings.baseline;
  if (baseline === undefined) return undefined;
  return baseline.y !== undefined
    ? { role: DimensionRole.Y, binding: baseline.y }
    : { role: DimensionRole.X, binding: baseline.x };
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
