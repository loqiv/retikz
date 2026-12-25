import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import type { CoordinateFrame } from '../../../contract';
import { RetikzPlotError } from '../../../error';

/** 解析期由 `CoordinateDefinition` 单源派生并附着于包内已解析坐标帧的投影校验与伴生通道元信息 */
export type CoordinateProjectionMeta = Readonly<{
  /** 解析并校验单元级 `properties.projection`；未提供时传入 `projection` 将报错 */
  parseCellProjection?: (params: JsonObject) => JsonObject;
  /** 解析并校验线段/轨迹级 `properties.projection`；未提供时传入 `projection` 将报错 */
  parseSegmentProjection?: (params: JsonObject) => JsonObject;
  /** 伴生单元投影通道名到投影参数键的映射表（如 `polar2D` 为 `{ 'polar.pull': 'pull' }`） */
  cellProjectionChannels?: Readonly<Record<string, string>>;
}>;

/** 包内传递的已解析坐标帧（公共纯空间 `CoordinateFrame` + 由 `CoordinateDefinition` 派生的投影元信息） */
export type ResolvedCoordinateFrame = CoordinateFrame & CoordinateProjectionMeta;

/** 构造坐标系投影覆盖参数的 fail-loud 解析函数，供内置与自定义坐标系共用 */
export const createProjectionParser =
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

/** 解析 mark 传入的 `properties.projection`，校验其被当前坐标帧支持且满足声明契约；不支持或非法时抛出 `RetikzPlotError` */
export const parseCoordinateProjection = (
  params: JsonObject | undefined,
  frame: ResolvedCoordinateFrame,
  target: 'cell' | 'segment',
): JsonObject | undefined => {
  if (params === undefined) return undefined;
  const parser = target === 'cell' ? frame.parseCellProjection : frame.parseSegmentProjection;
  if (parser === undefined) {
    throw new RetikzPlotError(`plot: ${target} projection options are not supported under "${frame.type}" coordinate`);
  }
  return parser(params);
};
