import type { InputFlowNode } from '@retikz/link-vanilla/flow';
import type { FC } from 'react';

import { LinkDisplayName } from '../display-name';
import type { FlowMarkerComponent } from './authoring';

/** `<FlowNode>` 声明组件属性 */
export type FlowNodeProps = InputFlowNode;

const FlowNodeComponent: FC<FlowNodeProps> = () => null;

/** 在 `<FlowDiagram>`、`<FlowGroup>` 或 `<FlowLayout>` 内声明单个 Flow 节点 */
export const FlowNode = FlowNodeComponent as FlowMarkerComponent<FlowNodeProps>;

FlowNode.displayName = LinkDisplayName.FlowNode;
FlowNode.flowMarkerKind = 'node';
