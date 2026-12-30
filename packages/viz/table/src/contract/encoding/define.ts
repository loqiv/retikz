import type { JsonObject } from '@retikz/foundation';

import type { CellVisualScaleDefinition } from './types';

/**
 * 定义单元格视觉比例尺能力并保留参数类型推断
 * @template TParams 经 `paramsSchema` 校验后传入 `resolve` 的 JSON 参数类型
 * @param definition 单元格视觉比例尺定义
 * @returns 原样返回的单元格视觉比例尺定义
 */
export const defineCellVisualScale = <TParams extends JsonObject>(
  definition: CellVisualScaleDefinition<TParams>,
): CellVisualScaleDefinition<TParams> => definition;
