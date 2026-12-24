import type { JsonObject } from '@retikz/foundation';
import type { ZodType } from 'zod';

import { RetikzPlotError } from '../../error';
import type { CellProjectableCoordinate, CoordinateFrame } from './types';

/**
 * 判断坐标帧是否支持 cell 类几何投影
 * @description interval、reference band 等 mark 先构造逻辑 CoordinateCell，再要求 frame.projectCell 把 CoordinateCell 投成 rect / sector / contour。
 *   这个 guard 只表示“能投 cell”，不表示 mark 侧一定能构造 cell；自定义 interval 仍需要 roleScales
 * @param coordinate 待检查的运行时坐标帧
 * @returns 是否提供可调用的 projectCell 能力
 */
export const hasProjectCell = (coordinate: CoordinateFrame): coordinate is CellProjectableCoordinate => {
  const candidate = coordinate as { projectCell?: unknown };
  return typeof candidate.projectCell === 'function';
};

/** 构造坐标系投影覆盖参数的 fail-loud 校验函数，供内置与自定义坐标系共用 */
export const createProjectionValidator =
  (
    schema: ZodType<JsonObject>,
    coordinateType: string,
    target: 'cell' | 'segment',
  ): ((projection: JsonObject) => JsonObject) =>
  projection => {
    const parsed = schema.safeParse(projection);
    if (!parsed.success) {
      throw new RetikzPlotError(
        `plot: invalid ${target} projection options for "${coordinateType}" coordinate: ${parsed.error.issues.map(issue => issue.message).join('; ')}`,
      );
    }
    return parsed.data;
  };

/** 校验 mark 传入的 `properties.projection` 是否被当前坐标帧支持且满足其声明的投影契约 */
export const validateCoordinateProjection = (
  projection: JsonObject | undefined,
  frame: CoordinateFrame,
  target: 'cell' | 'segment',
): JsonObject | undefined => {
  if (projection === undefined) return undefined;
  const validator = target === 'cell' ? frame.validateCellProjection : frame.validateSegmentProjection;
  if (validator === undefined) {
    throw new RetikzPlotError(`plot: ${target} projection options are not supported under "${frame.type}" coordinate`);
  }
  return validator(projection);
};
