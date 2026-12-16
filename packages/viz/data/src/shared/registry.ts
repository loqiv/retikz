import { RetikzDataError } from '../error';

/** 校验注册键为非空白字符串，保留原始值不裁剪 */
export const assertRegistrationKind = (kind: string, owner: 'statistic' | 'transform' | 'regression'): string => {
  if (kind.trim().length === 0) {
    throw new RetikzDataError(`data: ${owner} kind must be a non-blank string`);
  }

  return kind;
};

/**
 * 合并计算实现，并校验其引用当前 registry 的唯一语义身份
 * @template TDefinition 提供唯一注册键的语义定义类型
 * @template TImplementation 引用同一语义定义对象的计算实现类型
 */
export const resolveImplementationRegistry = <
  TDefinition extends { kind: string },
  TImplementation extends { definition: TDefinition },
>(
  definitions: ReadonlyMap<string, TDefinition>,
  implementations: ReadonlyArray<TImplementation>,
): Map<string, TImplementation> => {
  const registry = new Map<string, TImplementation>();

  for (const implementation of implementations) {
    const { kind } = implementation.definition;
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
