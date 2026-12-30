import type { JsonObject } from '@retikz/foundation';

import type { CellPresentationDefinition } from './types';

/**
 * 定义单元格呈现器并保留参数类型推断
 * @template TParams 经 `paramsSchema` 校验后传入 `present` 的 JSON 参数类型
 * @param definition 单元格呈现器定义
 * @returns 原样返回的单元格呈现器定义
 */
export const defineCellPresentation = <TParams extends JsonObject>(
  definition: CellPresentationDefinition<TParams>,
): CellPresentationDefinition<TParams> => definition;
