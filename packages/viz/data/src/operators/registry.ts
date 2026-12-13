import type { ZodType } from 'zod';

import { extractRegistrationKind } from '../shared';

/**
 * 从统计归约或行选择器的定义 schema 中提取唯一注册键
 * @description schema 必须是对象，且 `kind` 字段必须声明为非空字符串字面量
 * @param schema 算子定义的对象 schema
 * @returns `kind` 字面量对应的字符串值
 * @throws {RetikzDataError} `schema` 不是对象，或 `kind` 不是非空字符串字面量
 */
export const extractStatisticOperation = (schema: ZodType): string => extractRegistrationKind(schema, 'statistic');
