import { CHART_NAMESPACE } from '@retikz/chart';
import { pickDefined } from '@retikz/foundation';

import type { InputChartCoordinate, InputChartPresentation } from '../_normalize/chart';
import { normalizeChartCoordinate, normalizeChartPresentation } from '../_normalize/chart';
import type { ChartRecipeFields } from './types';

type ChartPartitionEncodings = Readonly<{
  row?: unknown;
  column?: unknown;
}>;

/**
 * 将 `row` / `column` 字符串字段简写展开为 `{ field }` 分面维度对象
 * @template TEncodings 当前图表的精确字段映射结构类型
 * @param encodings 原始字段映射配置
 * @returns 展开分面字段简写后的字段映射对象
 */
export const normalizeChartPartitionEncodings = <TEncodings extends ChartPartitionEncodings>(
  encodings: TEncodings,
) => ({
  ...encodings,
  ...(typeof encodings.row === 'string' ? { row: { field: encodings.row } } : {}),
  ...(typeof encodings.column === 'string' ? { column: { field: encodings.column } } : {}),
});

/**
 * 组装具体图表的 Source；仅由各配方决定是否展开分面字段简写
 * @template TInput 包含展示槽位、坐标系和配方字段的精确图表输入
 * @template TFamily 图表 family
 * @template TChartType 配方类型
 * @template TEncodings 配方归一化后的字段映射
 * @param input 当前图表的作者输入
 * @param type 图表 family
 * @param chartType 配方类型标识
 * @param encodings 当前配方处理后的字段映射
 * @returns 归一化的 Chart Source
 */
export const chartSourceOf = <
  TInput extends InputChartPresentation & ChartRecipeFields & { coordinate?: InputChartCoordinate },
  TFamily extends string,
  TChartType extends string,
  TEncodings,
>(
  input: TInput,
  type: TFamily,
  chartType: TChartType,
  encodings: TEncodings,
) => {
  const {
    title,
    subtitle,
    note,
    source,
    coordinate: coordinateInput,
    encodings: _encodings,
    properties: _properties,
    guides: _guides,
    marks: _marks,
    ...root
  } = input;
  const presentation = normalizeChartPresentation({ title, subtitle, note, source });
  const coordinate = normalizeChartCoordinate(coordinateInput);

  return {
    namespace: CHART_NAMESPACE,
    ...(presentation === undefined ? {} : { presentation }),
    ...root,
    ...(coordinate === undefined ? {} : { coordinate }),
    type,
    recipe: { chartType, encodings, ...pickDefined(input, ['properties', 'guides', 'marks']) },
  };
};
