import { LINK_NAMESPACE, LinkType } from '@retikz/link';
import type { IRFlowDiagram, IRFlowEdge, IRFlowGroup, IRFlowLayout, IRFlowNode } from '@retikz/link/flow';

/** Flow 节点的 Vanilla 编写输入 */
export type InputFlowNode = IRFlowNode;

/** Flow 可见分组的 Vanilla 编写输入 */
export type InputFlowGroup = IRFlowGroup;

/** Flow 固定排列容器的 Vanilla 编写输入 */
export type InputFlowLayout = IRFlowLayout;

/** Flow 边的 Vanilla 编写输入 */
export type InputFlowEdge = IRFlowEdge;

/** Flow 流程图的 Vanilla 编写输入（省略自动填充的 `namespace` 与 `type`） */
export type InputFlowDiagram = Omit<IRFlowDiagram, 'namespace' | 'type'>;

/**
 * 将 Vanilla 流程图输入补全固定标识，组装为 `IRFlowDiagram`
 * @param input 省略 `namespace` 与 `type` 的流程图输入
 * @returns 带 `namespace: 'link'` 与 `type: 'flow'` 的流程图 IR
 */
export const normalizeFlowDiagram = (input: InputFlowDiagram): IRFlowDiagram => {
  const { children, ...root } = input;
  return {
    ...root,
    namespace: LINK_NAMESPACE,
    type: LinkType.Flow,
    ...(children === undefined ? {} : { children }),
  };
};
