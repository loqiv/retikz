import type { ThemeDefinition } from '../../contract';
import { buildProviderRegistry } from '../registry';

const EMPTY_THEME_REGISTRY: ReadonlyMap<string, ThemeDefinition> = buildProviderRegistry({
  capability: 'theme',
  keyOf: (definition: ThemeDefinition) => definition.name,
});

/**
 * 构建主题定义注册表
 * @param custom 可选的自定义主题定义列表
 * @returns 按名称索引的只读主题注册表
 * @throws 存在重复主题名称时抛出 `RetikzCoreError`
 */
export const resolveThemeRegistry = (
  custom: ReadonlyArray<ThemeDefinition> | undefined = undefined,
): ReadonlyMap<string, ThemeDefinition> => {
  if (custom === undefined || custom.length === 0) return EMPTY_THEME_REGISTRY;
  return buildProviderRegistry({
    capability: 'theme',
    custom,
    keyOf: definition => definition.name,
  });
};
