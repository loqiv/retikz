import { RetikzDataError } from '../error';

/**
 * 按 `kind` 构建计算实现注册表，校验每个实现绑定的语义定义与 `definitions` 中为同一实例且无重复注册
 * @template TDefinition 带唯一 `kind` 键的语义定义类型
 * @template TImplementation 绑定到语义定义的计算实现类型
 */
export const buildImplementationRegistry = <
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
