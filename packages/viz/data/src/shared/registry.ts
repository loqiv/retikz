import type { ZodType } from 'zod';
import { ZodLiteral, ZodObject } from 'zod';

import { RetikzDataError } from '../error';

/**
 * 从统计算子、数据变换或回归方法的定义 Schema 中提取唯一注册键 `kind`
 * @description Schema 必须是对象且 `kind` 字段为唯一字符串字面量；`regression` 额外拒绝纯空白字面量，均保留原始字面量不裁剪
 * @param schema 算子、变换或回归定义的对象 Schema
 * @param owner 所属注册域，用于错误提示及空白校验分支
 * @returns `kind` 字面量对应的字符串值
 * @throws {RetikzDataError} Schema 不是对象，或 `kind` 不是合法字符串字面量
 */
export const extractRegistrationKind = (schema: ZodType, owner: 'statistic' | 'transform' | 'regression'): string => {
  const regression = owner === 'regression';
  if (!(schema instanceof ZodObject)) {
    throw new RetikzDataError(
      regression
        ? 'data: regression schema must be an object with a literal kind'
        : `data: ${owner} registration schema must be a ZodObject with a literal kind field`,
    );
  }

  const kind = schema.shape.kind;
  const value = kind instanceof ZodLiteral && kind.values.size === 1 ? kind.value : undefined;
  if (typeof value !== 'string' || (regression ? value.trim() : value).length === 0) {
    throw new RetikzDataError(
      regression
        ? 'data: regression kind must be a non-blank literal'
        : `data: ${owner} registration schema must declare kind as a non-empty z.literal string`,
    );
  }

  return value;
};

/**
 * 合并计算实现，并校验其引用当前 registry 的唯一语义身份
 * @template TDefinition 提供语义 schema 的定义类型
 * @template TImplementation 引用同一语义定义对象的计算实现类型
 */
export const resolveImplementationRegistry = <
  TDefinition extends { schema: ZodType },
  TImplementation extends { definition: TDefinition },
>(
  definitions: ReadonlyMap<string, TDefinition>,
  implementations: ReadonlyArray<TImplementation>,
  owner: 'statistic' | 'transform' | 'regression',
): Map<string, TImplementation> => {
  const registry = new Map<string, TImplementation>();

  for (const implementation of implementations) {
    const kind = extractRegistrationKind(implementation.definition.schema, owner);
    if (definitions.get(kind) !== implementation.definition) {
      throw new RetikzDataError(`data: implementation "${kind}" must reference the registered semantic Definition`);
    }

    if (registry.has(kind)) throw new RetikzDataError(`data: duplicate implementation registration: "${kind}"`);

    registry.set(kind, implementation);
  }

  return registry;
};

/**
 * 冻结 definition 列表及其直接元素
 * @description 阻止公开内置列表与 definition 属性被运行时改写；schema 等嵌套依赖保持原有实例
 * @template TDefinition 要冻结的定义对象类型，保留数组成员的精确类型
 */
export const freezeDefinitions = <TDefinition extends object>(
  definitions: ReadonlyArray<TDefinition>,
): ReadonlyArray<TDefinition> => Object.freeze(definitions.map(definition => Object.freeze(definition)));
