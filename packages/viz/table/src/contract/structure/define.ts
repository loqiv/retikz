import type { IRTableStructureOperation } from '../../schemas';
import type { TableStructureDefinition } from './types';

/**
 * 定义表格结构能力并保留 `kind` 与结构操作类型推断
 * @template TKind 表格结构的唯一注册名称
 * @template TStructure 经 `schema` 校验后传入 `build` 的结构操作类型
 * @param definition 表格结构定义
 * @returns 原样返回的表格结构定义
 */
export const defineTableStructure = <
  const TKind extends string,
  TStructure extends IRTableStructureOperation & { kind: NoInfer<TKind> },
>(
  definition: TableStructureDefinition<TStructure, TKind>,
): TableStructureDefinition<TStructure, TKind> => definition;
