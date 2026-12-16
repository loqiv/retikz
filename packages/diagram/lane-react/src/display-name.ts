import type { ValueOf } from '@retikz/foundation';

/** Lane React 组件及内部嵌入标记的 `displayName` 常量 */
export const LaneDisplayName = {
  /** `Branch` 声明组件展示名 */
  Branch: 'RetikzLaneBranch',
  /** `BranchDiagram` 组件展示名 */
  BranchDiagram: 'RetikzLaneBranchDiagram',
  /** `BranchNode` 声明组件展示名 */
  BranchNode: 'RetikzLaneBranchNode',
  /** 独立渲染 `BranchDiagram` 时使用的内部嵌入标记展示名 */
  BranchRuntimeEmbed: 'RetikzLaneBranchRuntimeEmbed',
} as const;

/** Lane React 组件显示名称取值 */
export type LaneDisplayName = ValueOf<typeof LaneDisplayName>;
