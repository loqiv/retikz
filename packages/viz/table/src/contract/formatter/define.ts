import type { JsonObject } from '@retikz/foundation';

import type { CellFormatterDefinition } from './types';

/**
 * 定义单元格格式化器并保留参数类型推断
 * @template TParams 经 `paramsSchema` 校验后传入 `format` 的 JSON 参数类型
 * @param definition 单元格格式化器定义
 * @returns 原样返回的单元格格式化器定义
 */
export const defineCellFormatter = <TParams extends JsonObject>(
  definition: CellFormatterDefinition<TParams>,
): CellFormatterDefinition<TParams> => definition;
