import { createReadonlyMap } from '@retikz/foundation';

import { RetikzDataError, RetikzDataErrorCode } from '../error';

/** 构造带内置只读缓存的语义定义注册表解析函数；省略自定义项时复用只读内置快照 */
export const createDefinitionRegistryResolver = <TDefinition>(options: {
  builtins: ReadonlyArray<TDefinition>;
  getKey: (definition: TDefinition) => string;
  formatDuplicateError: (key: string) => string;
}): ((custom?: ReadonlyArray<TDefinition>) => ReadonlyMap<string, TDefinition>) => {
  const builtinRegistry = createReadonlyMap(
    options.builtins.map(definition => [options.getKey(definition), definition] as const),
  );

  return (custom = []) => {
    if (custom.length === 0) return builtinRegistry;

    const registry = new Map(builtinRegistry);
    for (const definition of custom) {
      const key = options.getKey(definition);
      if (registry.has(key)) {
        throw new RetikzDataError(options.formatDuplicateError(key), {
          code: RetikzDataErrorCode.ProviderDuplicate,
          providerKey: key,
        });
      }
      registry.set(key, definition);
    }

    return createReadonlyMap(registry);
  };
};

/** 按 `kind` 合并内置与自定义计算实现为只读映射，拒绝重复注册 */
export const indexImplementations = <TImplementation extends { definition: { kind: string } }>(
  builtins: ReadonlyArray<TImplementation>,
  custom: ReadonlyArray<TImplementation> = [],
): ReadonlyMap<string, TImplementation> => {
  const registry = new Map<string, TImplementation>();

  for (const implementation of [...builtins, ...custom]) {
    const { kind } = implementation.definition;
    if (registry.has(kind)) {
      throw new RetikzDataError(`data: duplicate implementation registration: "${kind}"`, {
        code: RetikzDataErrorCode.ProviderDuplicate,
        providerKey: kind,
      });
    }
    registry.set(kind, implementation);
  }

  return createReadonlyMap(registry);
};

/** 按 `kind` 构建计算实现注册表，校验每个实现绑定的语义定义与 `definitions` 中为同一实例且无重复注册 */
export const buildImplementationRegistry = <
  TDefinition extends { kind: string },
  TImplementation extends { definition: TDefinition },
>(
  definitions: ReadonlyMap<string, TDefinition>,
  implementations: ReadonlyArray<TImplementation>,
): ReadonlyMap<string, TImplementation> => {
  const registry = new Map<string, TImplementation>();

  for (const implementation of implementations) {
    const { kind } = implementation.definition;
    if (definitions.get(kind) !== implementation.definition) {
      throw new RetikzDataError(`data: implementation "${kind}" must reference the registered semantic Definition`, {
        code: RetikzDataErrorCode.ProviderUnknown,
        providerKey: kind,
      });
    }

    if (registry.has(kind)) {
      throw new RetikzDataError(`data: duplicate implementation registration: "${kind}"`, {
        code: RetikzDataErrorCode.ProviderDuplicate,
        providerKey: kind,
      });
    }

    registry.set(kind, implementation);
  }

  return createReadonlyMap(registry);
};
