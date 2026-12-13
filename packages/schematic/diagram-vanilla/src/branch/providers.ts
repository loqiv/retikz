import { sharedDiagramDefinitionKeys } from '../_diagram/adapter';

/** Branch 扩展定义的完整字段清单 */
export const branchDiagramDefinitionKeys = {
  ...sharedDiagramDefinitionKeys,
  branchLayouts: true,
  defaultBranchLayout: true,
} as const;
