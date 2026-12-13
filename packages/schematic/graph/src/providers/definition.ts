import { RetikzGraphError, RetikzGraphErrorCode } from '../errors';

/** Graph 能力表按注册键报告重复与缺失 */
export const duplicateDefinition = (capability: string, key: string): RetikzGraphError =>
  new RetikzGraphError({
    code: RetikzGraphErrorCode.ProviderDefinitionDuplicate,
    message: `${capability} '${key}' is already registered.`,
    details: { capability, key },
  });

export const missingDefinition = (capability: string, key: string, availableKeys: Iterable<string>): RetikzGraphError =>
  new RetikzGraphError({
    code: RetikzGraphErrorCode.ProviderDefinitionNotRegistered,
    message: `${capability} '${key}' is not registered.`,
    details: { capability, key, availableKeys: [...availableKeys] },
  });

/** 必需定义缺失时保留该能力的候选键顺序 */
export const requiredDefinition = <T>(registry: ReadonlyMap<string, T>, key: string, capability: string): T => {
  const definition = registry.get(key);
  if (definition === undefined) throw missingDefinition(capability, key, registry.keys());
  return definition;
};
