import { RetikzExtensionError, RetikzExtensionErrorCode } from '../errors';
import type { RibbonCapDefinition } from './cap-contract';

/** 合并内置与自定义流带端帽定义并生成按名称索引的只读注册表；同名且同引用时去重，同名但指向不同定义对象时抛出 `RetikzExtensionError`（`RegistryConflict`） */
export const resolveRibbonCapRegistry = (
  builtins: ReadonlyArray<RibbonCapDefinition>,
  custom: ReadonlyArray<RibbonCapDefinition> = [],
): ReadonlyMap<string, RibbonCapDefinition> => {
  const registry = new Map<string, RibbonCapDefinition>();

  for (const definition of [...builtins, ...custom]) {
    const previous = registry.get(definition.name);
    if (previous !== undefined && previous !== definition) {
      throw new RetikzExtensionError({
        code: RetikzExtensionErrorCode.RegistryConflict,
        message: `Ribbon cap '${definition.name}' is defined more than once.`,
        details: { name: definition.name },
      });
    }

    registry.set(definition.name, definition);
  }

  return registry;
};
