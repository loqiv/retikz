import { BuiltinDataScale, FieldMeasurementType } from '@retikz/data';
import { isRecord } from '@retikz/foundation';
import type { JsonObject } from '@retikz/foundation';
import type { IRPlotGuide } from '@retikz/plot';
import { PlotGuide } from '@retikz/plot';

import { chartRecipeId } from '../../_chart/resolve';
import type { ChartEncodingSlotDescriptor } from '../../_chart/resolve';
import { RetikzChartError, RetikzChartErrorCode } from '../../error';

const invalidPoint = (message: string, path: ReadonlyArray<string | number>): RetikzChartError =>
  new RetikzChartError({
    code: RetikzChartErrorCode.ResolveInputInvalid,
    message,
    details: { path },
  });

/** 从已解析的编码对象中读取必需字段名；字段缺失或为空时抛出 `CHART_RESOLVE_INPUT_INVALID` */
export const requireChartField = (values: JsonObject, name: string, path: ReadonlyArray<string | number>): string => {
  const value = values[name];
  if (typeof value === 'string' && value.length > 0) return value;
  if (isRecord(value) && typeof value.field === 'string' && value.field.length > 0) {
    return value.field;
  }

  throw invalidPoint(`Chart field "${name}" is required`, path);
};

/** 从已解析的直接字段映射值中提取字段名与可选具名比例尺；结构非法时抛出 `CHART_RESOLVE_INPUT_INVALID` */
export const requirePointFieldMapping = (
  value: unknown,
  path: ReadonlyArray<string | number>,
): Readonly<{ field: string; scale?: string }> => {
  if (typeof value === 'string' && value.length > 0) return { field: value };
  if (isRecord(value)) {
    const field = value.field;
    const scale = value.scale;
    if (typeof field === 'string' && field.length > 0 && (scale === undefined || typeof scale === 'string')) {
      return { field, ...(scale === undefined ? {} : { scale }) };
    }
  }

  throw invalidPoint('Chart encoding must be a resolved direct field mapping', path);
};

type PointFieldEncodingSlot = 'x' | 'y' | 'color' | 'size' | 'opacity' | 'shape';

type PointPositionFieldEncodingSlot = Extract<PointFieldEncodingSlot, 'x' | 'y'>;

/** 为指定 Point `chartType` 创建 `x`、`y` 位置通道的字段槽位描述符 */
export const pointPositionSlotDescriptorsOf = (
  chartType: string,
): ReadonlyArray<ChartEncodingSlotDescriptor<PointPositionFieldEncodingSlot>> => [
  {
    slot: 'x',
    scale: {
      family: 'position',
      positionRole: 'x',
      recipeFallback: { name: chartRecipeId(chartType, 'scale.x'), type: BuiltinDataScale.Linear },
    },
  },
  {
    slot: 'y',
    scale: {
      family: 'position',
      positionRole: 'y',
      recipeFallback: { name: chartRecipeId(chartType, 'scale.y'), type: BuiltinDataScale.Linear },
    },
  },
];

/** 为指定 Point `chartType` 创建包含位置、颜色、尺寸、透明度与形状通道的完整字段槽位描述符 */
export const pointSlotDescriptorsOf = (
  chartType: string,
): ReadonlyArray<ChartEncodingSlotDescriptor<PointFieldEncodingSlot>> => [
  ...pointPositionSlotDescriptorsOf(chartType),
  { slot: 'color', scale: { family: 'channel' } },
  {
    slot: 'size',
    outputType: FieldMeasurementType.Continuous,
    scale: { family: 'channel' },
  },
  {
    slot: 'opacity',
    outputType: FieldMeasurementType.Continuous,
    scale: { family: 'channel' },
  },
  { slot: 'shape' },
];

/** 当编码中包含 `size` 字段时返回尺寸图例配置，否则返回 `undefined`；`size` 槽位非法时抛出 `CHART_RESOLVE_INPUT_INVALID` */
export const buildSizeGuide = (encodings: JsonObject): IRPlotGuide | undefined => {
  if (!Object.hasOwn(encodings, 'size')) return undefined;
  requirePointFieldMapping(encodings.size, ['recipe', 'encodings', 'size']);
  return { type: PlotGuide.Legend, channel: 'size' };
};
