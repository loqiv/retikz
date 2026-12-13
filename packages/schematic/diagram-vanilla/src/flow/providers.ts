import { sharedDiagramDefinitionKeys } from '../_diagram/adapter';

/** Flow 扩展定义的完整字段清单 */
export const flowDiagramDefinitionKeys = {
  ...sharedDiagramDefinitionKeys,
  flowThemeDefinitions: true,
  flowLayouts: true,
  defaultFlowLayout: true,
} as const;
