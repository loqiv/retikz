import type { InputFlowNode } from '@retikz/link-vanilla/flow';
import type { FC } from 'react';

import { LinkDisplayName } from '../display-name';
import type { FlowMarkerComponent } from './authoring';

/** `<FlowNodes>` 批量清单的单项输入（字符串简写同时充当 `id` 与 `text`，或完整节点对象） */
export type FlowNodeItem = string | InputFlowNode;

/** `<FlowNodes>` 批量声明组件属性 */
export type FlowNodesProps = Readonly<{
  /** 有序节点声明列表 */
  items: ReadonlyArray<FlowNodeItem>;
  /** 为 `true` 时表示本清单已声明当前容器的全部直接节点，不可与同容器内其他节点声明混用 */
  complete?: boolean;
}>;

const FlowNodesComponent: FC<FlowNodesProps> = () => null;

/** 在 `<FlowDiagram>`、`<FlowGroup>` 或 `<FlowLayout>` 内批量声明多个 Flow 节点 */
export const FlowNodes = FlowNodesComponent as FlowMarkerComponent<FlowNodesProps>;

FlowNodes.displayName = LinkDisplayName.FlowNodes;
FlowNodes.flowMarkerKind = 'nodes';
