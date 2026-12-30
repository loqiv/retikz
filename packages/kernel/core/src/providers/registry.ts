import { createReadonlyMap } from '@retikz/foundation';

import { RetikzCoreError, RetikzCoreErrorCode } from '../error';

/** 按注册键索引的能力定义集合 */
export type ProviderRegistry<TDefinition> = ReadonlyMap<string, TDefinition>;

/** 创建能力注册表所需的内置项、自定义项与键提取规则 */
type ProviderRegistryOptions<TDefinition> = {
  /** 能力名称，用于错误信息 */
  capability: string;
  /**
   * 内置 provider 注册表，先注册
   * @default new Map()
   */
  builtins?: ProviderRegistry<TDefinition>;
  /**
   * 保留的名称集合，不允许自定义定义覆盖
   * @default undefined
   */
  reservedKeys?: ReadonlySet<string>;
  /**
   * 运行时注入的 provider definitions
   * @default []
   */
  custom?: ReadonlyArray<TDefinition>;
  /** 从 definition 读取 registry key */
  keyOf: (definition: TDefinition) => string;
};

/** 按内置项、自定义项顺序创建能力注册表；注册键重复、覆盖内置项或命中保留名时抛出 `RetikzCoreError` */
export const buildProviderRegistry = <TDefinition>({
  capability,
  builtins = new Map(),
  reservedKeys,
  custom = [],
  keyOf,
}: ProviderRegistryOptions<TDefinition>): ProviderRegistry<TDefinition> => {
  const registry = new Map(builtins);

  for (const definition of custom) {
    const key = keyOf(definition);
    if (reservedKeys?.has(key)) {
      throw new RetikzCoreError(RetikzCoreErrorCode.Provider, `reserved ${capability} name: "${key}"`);
    }
    if (registry.has(key)) {
      throw new RetikzCoreError(RetikzCoreErrorCode.Provider, `duplicate ${capability} registration: "${key}"`);
    }

    registry.set(key, definition);
  }

  return createReadonlyMap(registry);
};

/** 按注册键查找能力定义，未找到时抛出 `RetikzCoreError` 并附带已注册名称 */
export const requireProviderDefinition = <TDefinition>(
  registry: ProviderRegistry<TDefinition>,
  key: string,
): TDefinition => {
  const registeredNames = (): string => {
    const names = [...registry.keys()];
    return names.sort().join(', ') || '(none registered)';
  };

  const definition = registry.get(key);
  if (definition !== undefined) return definition;

  throw new RetikzCoreError(
    RetikzCoreErrorCode.Provider,
    `Unknown provider '${key}'; available: ${registeredNames()}.`,
  );
};
