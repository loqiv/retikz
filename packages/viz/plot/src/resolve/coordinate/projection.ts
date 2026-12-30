import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { AnyCoordinateDefinition } from '../../contract';
import { RetikzPlotError } from '../../error';

/** 由 `CoordinateDefinition` 单源派生的独立投影校验与伴生通道绑定（不污染运行时 `CoordinateFrame`） */
export type CoordinateProjectionBinding = Readonly<{
  /** 对应坐标系的注册类型标识 */
  coordinateType: string;
  /** 解析并校验单元级 `properties.projectionOptions`；省略表示该坐标系不支持单元投影参数 */
  parseCell?: (params: JsonObject) => JsonObject;
  /** 解析并校验线段/轨迹级 `properties.projectionOptions`；省略表示该坐标系不支持线段投影参数 */
  parseSegment?: (params: JsonObject) => JsonObject;
  /** 伴生单元投影通道名到投影参数键的映射表（如 `polar2D` 为 `{ 'polar.pull': 'pull' }`） */
  cellProjectionChannels?: Readonly<Record<string, string>>;
}>;

const makeProjectionParser =
  (
    schema: ZodType<JsonObject>,
    coordinateType: string,
    target: 'cell' | 'segment',
  ): ((params: JsonObject) => JsonObject) =>
  params => {
    const parsed = schema.safeParse(params);
    if (!parsed.success) {
      throw new RetikzPlotError(
        `plot: invalid ${target} projection options for "${coordinateType}" coordinate: ${parsed.error.issues.map(issue => issue.message).join('; ')}`,
      );
    }
    return parsed.data;
  };

/** 从 `CoordinateDefinition` 派生独立投影元数据绑定，不附着到运行时 `CoordinateFrame` */
export const buildCoordinateProjectionBinding = (
  definition: Pick<AnyCoordinateDefinition, 'type' | 'projection'>,
): CoordinateProjectionBinding => {
  const cellSchema = definition.projection?.cell;
  const segmentSchema = definition.projection?.segment;
  const cellChannels = definition.projection?.cellChannels;
  const cellChannelEntries = cellChannels === undefined ? [] : Object.entries(cellChannels);
  const cellProjectionChannels =
    cellChannelEntries.length === 0
      ? undefined
      : Object.fromEntries(cellChannelEntries.map(([paramKey, channelDef]) => [channelDef.channel, paramKey]));
  return {
    coordinateType: definition.type,
    ...(cellSchema !== undefined ? { parseCell: makeProjectionParser(cellSchema, definition.type, 'cell') } : {}),
    ...(segmentSchema !== undefined
      ? { parseSegment: makeProjectionParser(segmentSchema, definition.type, 'segment') }
      : {}),
    ...(cellProjectionChannels !== undefined ? { cellProjectionChannels } : {}),
  };
};

/** 校验 mark 传入的 `properties.projectionOptions` 是否被当前坐标系支持且满足声明契约；不支持或非法时抛出 `RetikzPlotError` */
export const parseCoordinateProjection = (
  params: JsonObject | undefined,
  projection: CoordinateProjectionBinding | undefined,
  coordinateType: string,
  target: 'cell' | 'segment',
): JsonObject | undefined => {
  if (params === undefined) return undefined;
  const parser = target === 'cell' ? projection?.parseCell : projection?.parseSegment;
  if (parser === undefined) {
    throw new RetikzPlotError(
      `plot: ${target} projection options are not supported under "${projection?.coordinateType ?? coordinateType}" coordinate`,
    );
  }
  return parser(params);
};
