import type { InputFlowEdge } from '@retikz/link-vanilla/flow';
import type { FC } from 'react';

import { LinkDisplayName } from '../display-name';
import type { FlowMarkerComponent } from './authoring';

/** `<FlowEdges>` 批量清单的单项输入（`[source, target]` 元组简写或完整边对象） */
export type FlowEdgeItem = readonly [string, string] | InputFlowEdge;

/** `<FlowEdges>` 批量声明组件属性 */
export type FlowEdgesProps = Readonly<{
  /** 有序边声明列表 */
  items: ReadonlyArray<FlowEdgeItem>;
  /** 为 `true` 时表示本清单已声明整张流程图的全部边，不可与其他边声明混用 */
  complete?: boolean;
}>;

const FlowEdgesComponent: FC<FlowEdgesProps> = () => null;

/** 在 `<FlowDiagram>` 根级批量声明多条 Flow 边 */
export const FlowEdges = FlowEdgesComponent as FlowMarkerComponent<FlowEdgesProps>;

FlowEdges.displayName = LinkDisplayName.FlowEdges;
FlowEdges.flowMarkerKind = 'edges';
