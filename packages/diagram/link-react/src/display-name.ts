import type { ValueOf } from '@retikz/foundation';

/** Link React 组件及内部嵌入标记的 `displayName` 常量 */
export const LinkDisplayName = {
  /** `FlowDiagram` 组件展示名 */
  FlowDiagram: 'RetikzLinkFlowDiagram',
  /** `FlowEdge` 声明组件展示名 */
  FlowEdge: 'RetikzLinkFlowEdge',
  /** `FlowEdges` 批量声明组件展示名 */
  FlowEdges: 'RetikzLinkFlowEdges',
  /** `FlowGroup` 声明组件展示名 */
  FlowGroup: 'RetikzLinkFlowGroup',
  /** `FlowLayout` 声明组件展示名 */
  FlowLayout: 'RetikzLinkFlowLayout',
  /** `FlowNode` 声明组件展示名 */
  FlowNode: 'RetikzLinkFlowNode',
  /** `FlowNodes` 批量声明组件展示名 */
  FlowNodes: 'RetikzLinkFlowNodes',
  /** 独立渲染 `FlowDiagram` 时使用的内部嵌入标记展示名 */
  FlowRuntimeEmbed: 'RetikzLinkFlowRuntimeEmbed',
} as const;

/** Link React 组件显示名称取值 */
export type LinkDisplayName = ValueOf<typeof LinkDisplayName>;
