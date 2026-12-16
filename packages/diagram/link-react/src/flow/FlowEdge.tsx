import type { InputFlowEdge } from '@retikz/link-vanilla/flow';
import type { FC } from 'react';

import { LinkDisplayName } from '../display-name';
import type { FlowMarkerComponent } from './authoring';

/** `<FlowEdge>` 声明组件属性 */
export type FlowEdgeProps = InputFlowEdge;

const FlowEdgeComponent: FC<FlowEdgeProps> = () => null;

/** 在 `<FlowDiagram>` 根级声明单条 Flow 边 */
export const FlowEdge = FlowEdgeComponent as FlowMarkerComponent<FlowEdgeProps>;

FlowEdge.displayName = LinkDisplayName.FlowEdge;
FlowEdge.flowMarkerKind = 'edge';
