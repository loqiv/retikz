import { RetikzDiagramError, RetikzDiagramErrorCode } from '../../../errors';
import type { DiagramThemeDefinition } from '../../contract';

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
      throw new RetikzDiagramError({
        code: RetikzDiagramErrorCode.ProviderDefinitionDuplicate,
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
 * 校验自定义 Diagram 主题定义并构建按名称索引的注册表
 * @param custom 自定义 Diagram 主题定义列表
 * @returns 按主题名称索引的只读映射
 * @throws {RetikzDiagramError} 出现同名主题定义时抛出 `DIAGRAM_PROVIDER_DEFINITION_DUPLICATE`
 */
export const resolveDiagramThemeRegistry = (
  custom: ReadonlyArray<DiagramThemeDefinition> | undefined = undefined,
): ReadonlyMap<string, DiagramThemeDefinition> => indexThemeDefinitions(custom, 'Diagram', 'reject');
