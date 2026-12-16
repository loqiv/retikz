import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { LaneDefinitionOptions, LaneThemeDefinition } from './contract';

/** 主题名称必须唯一；各入口显式选择是否允许同一对象重复出现 */
export const indexThemeDefinitions = <TDefinition extends Readonly<{ name: string }>>(
  custom: ReadonlyArray<TDefinition> | undefined,
  owner: string,
  repeatedReference: 'deduplicate' | 'reject',
): ReadonlyMap<string, TDefinition> => {
  const registry = new Map<string, TDefinition>();
  for (const definition of custom ?? []) {
    const existing = registry.get(definition.name);
    if (existing === definition && repeatedReference === 'deduplicate') continue;
    if (existing !== undefined) {
      throw new RetikzLaneError({
        code: RetikzLaneErrorCode.ProviderDefinitionDuplicate,
        message: `${owner} theme '${definition.name}' is already registered.`,
        details: {
          capability: `${owner.toLowerCase()}-theme`,
          key: definition.name,
          availableKeys: [...registry.keys()],
        },
      });
    }
    registry.set(definition.name, definition);
  }
  return registry;
};

/**
 * 校验自定义 Lane 主题定义并构建按名称索引的注册表
 * @param custom 自定义 Lane 主题定义列表
 * @returns 按主题名称索引的只读映射
 * @throws {RetikzLaneError} 出现同名主题定义时抛出 `LANE_PROVIDER_DEFINITION_DUPLICATE`
 */
export const resolveLaneThemeRegistry = (
  custom: ReadonlyArray<LaneThemeDefinition> | undefined = undefined,
): ReadonlyMap<string, LaneThemeDefinition> => indexThemeDefinitions(custom, 'Lane', 'reject');

/** 单次 Lane 编译装配共享的已解析主题注册表 */
export type LaneDefinitionRegistries = Readonly<{
  /** 按名称索引的 Lane 主题定义注册表 */
  laneThemeDefinitions: ReadonlyMap<string, LaneThemeDefinition>;
}>;

/**
 * 校验并构建 Lane 共享扩展定义的注册表集合
 * @param options Lane 扩展配置，默认为空对象
 * @returns 已校验的注册表集合
 * @throws {RetikzLaneError} 存在重名主题定义时抛出 `LANE_PROVIDER_DEFINITION_DUPLICATE`
 */
export const resolveLaneDefinitionOptions = (options: LaneDefinitionOptions = {}): LaneDefinitionRegistries => ({
  laneThemeDefinitions: resolveLaneThemeRegistry(options.laneThemeDefinitions),
});
