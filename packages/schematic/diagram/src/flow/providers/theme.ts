import { indexThemeDefinitions } from '../../_diagram';
import type { FlowThemeDefinition } from '../contract';

/**
 * 校验自定义 Flow 主题定义并构建按名称索引的注册表；相同对象引用自动去重
 * @param custom 自定义 Flow 主题定义列表
 * @returns 按主题名称索引的只读映射
 * @throws {RetikzDiagramError} 同名收到不同主题定义对象时抛出 `DIAGRAM_PROVIDER_DEFINITION_DUPLICATE`
 */
export const resolveFlowThemeRegistry = (
  custom: ReadonlyArray<FlowThemeDefinition> | undefined = undefined,
): ReadonlyMap<string, FlowThemeDefinition> => indexThemeDefinitions(custom, 'Flow', 'deduplicate');
