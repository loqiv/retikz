import { LANE_NAMESPACE, LaneType } from '@retikz/lane';
import type { IRBranch, IRBranchDiagram, IRBranchNode } from '@retikz/lane/branch';

/** 分支节点的 Vanilla 编写输入 */
export type InputBranchNode = IRBranchNode;

/** 单条有序分支路径的 Vanilla 编写输入 */
export type InputBranch = IRBranch;

/** 分支图的 Vanilla 编写输入（省略自动填充的 `namespace` 与 `type`） */
export type InputBranchDiagram = Omit<IRBranchDiagram, 'namespace' | 'type'>;

/**
 * 将 Vanilla 分支图输入补全固定标识并组装为 `IRBranchDiagram`
 * @param input 省略 `namespace` 与 `type` 的分支图输入
 * @returns 带 `namespace: 'lane'` 与 `type: 'branch'` 的分支图 IR
 */
export const normalizeBranchDiagram = (input: InputBranchDiagram): IRBranchDiagram => ({
  ...input,
  namespace: LANE_NAMESPACE,
  type: LaneType.Branch,
});
