import type { IRNode } from '@retikz/core';

import { RetikzLaneError, RetikzLaneErrorCode } from '../errors';
import type { CanonicalBranchLayoutConfig } from './contract';
import type { IRBranchDiagram } from './schema';
import { BranchLayoutIntentSchema, BranchNodeLayoutSchema, BranchNodeSchema } from './schema';

/** 校验引用并完成拓扑排序后的规范分支图模型 */
export type CanonicalBranchDiagram = Readonly<{
  /** 原始分支图 IR 输入 */
  source: IRBranchDiagram;
  /** 按稳定拓扑序排列、且已补全默认形状与尺寸的 Core Node 列表 */
  nodes: ReadonlyArray<
    IRNode & {
      /** 与分支引用和布局输出对应的唯一节点标识 */
      id: string;
    }
  >;
  /** 已补全方向与净间距默认值的布局配置 */
  layout: CanonicalBranchLayoutConfig;
}>;

const DEFAULT_NODE_SHAPE = BranchNodeSchema.shape.shape.parse(undefined);
const DEFAULT_NODE_MINIMUM_SIZE = BranchNodeLayoutSchema.shape.minimumSize.parse(undefined);

const DEFAULT_BRANCH_LAYOUT = BranchLayoutIntentSchema.parse({});

/** 校验分支图的节点与分支引用完整性，并按声明顺序稳定拓扑排序节点。`id` 重复、引用缺失、存在未引用节点、分支内重复或成环时抛出 `RetikzLaneError` */
export const resolveBranchDiagram = (source: IRBranchDiagram): CanonicalBranchDiagram => {
  const throwBranchResolveError = (
    message: string,
    path: Array<string | number>,
    topology = false,
    extraDetails: Readonly<Record<string, unknown>> = {},
  ): never => {
    throw new RetikzLaneError({
      code: topology ? RetikzLaneErrorCode.BranchTopologyInvalid : RetikzLaneErrorCode.BranchReferenceInvalid,
      message,
      details: { stage: 'resolve', path, ...extraDetails },
    });
  };

  const byId = new Map<string, (typeof source.nodes)[number]>();
  source.nodes.forEach((node, index) => {
    if (byId.has(node.id)) {
      throwBranchResolveError(
        `Branch node ids must be unique (duplicate '${node.id}').`,
        ['nodes', index, 'id'],
        false,
        { relatedIds: [node.id] },
      );
    }
    byId.set(node.id, node);
  });

  const branches = new Set<string>();
  const used = new Set<string>();
  const edges = new Map(source.nodes.map(node => [node.id, new Set<string>()]));
  const indegree = new Map(source.nodes.map(node => [node.id, 0]));
  const availableNodeIds = [...byId.keys()].sort();
  source.branches.forEach((branch, index) => {
    if (branches.has(branch.id)) {
      throwBranchResolveError(
        `Branch ids must be unique (duplicate '${branch.id}').`,
        ['branches', index, 'id'],
        false,
        { relatedIds: [branch.id] },
      );
    }
    branches.add(branch.id);
    const members = new Set<string>();
    branch.nodes.forEach((id, memberIndex) => {
      const path = ['branches', index, 'nodes', memberIndex];
      if (!byId.has(id)) {
        throwBranchResolveError(
          `Unknown Branch node '${id}' (available: ${availableNodeIds.join(', ')}).`,
          path,
          false,
          { relatedIds: [id], available: availableNodeIds },
        );
      }
      if (members.has(id)) {
        throwBranchResolveError(`Repeated node '${id}' in a branch.`, path, true, { relatedIds: [branch.id, id] });
      }
      members.add(id);
      used.add(id);
      if (memberIndex > 0) {
        const previous = branch.nodes[memberIndex - 1];
        const targets = edges.get(previous)!;
        if (!targets.has(id)) {
          targets.add(id);
          indegree.set(id, indegree.get(id)! + 1);
        }
      }
    });
  });

  if (source.mainBranch !== undefined && !branches.has(source.mainBranch)) {
    const availableBranches = [...branches].sort();
    throwBranchResolveError(
      `Unknown mainBranch '${source.mainBranch}' (available: ${availableBranches.join(', ')}).`,
      ['mainBranch'],
      false,
      { received: source.mainBranch, available: availableBranches },
    );
  }
  source.nodes.forEach((node, index) => {
    if (!used.has(node.id)) {
      throwBranchResolveError(`Unused Branch node '${node.id}'.`, ['nodes', index], false, { relatedIds: [node.id] });
    }
  });

  const order: Array<string> = [];
  const remaining = new Set(byId.keys());

  while (remaining.size > 0) {
    const id = source.nodes.find(node => remaining.has(node.id) && indegree.get(node.id) === 0)?.id;
    if (id === undefined) {
      return throwBranchResolveError('Branch progression must be acyclic.', ['branches'], true, {
        relatedIds: [...remaining],
      });
    }

    remaining.delete(id);
    order.push(id);

    for (const target of edges.get(id)!) indegree.set(target, indegree.get(target)! - 1);
  }

  return {
    source,
    layout: {
      direction: source.layout?.direction ?? DEFAULT_BRANCH_LAYOUT.direction,
      nodeGap: source.layout?.nodeGap ?? DEFAULT_BRANCH_LAYOUT.nodeGap,
      laneGap: source.layout?.laneGap ?? DEFAULT_BRANCH_LAYOUT.laneGap,
    },
    nodes: order.map(id => {
      const { labels, layout, shape, ...node } = byId.get(id)!;
      return {
        ...node,
        type: 'node',
        position: [0, 0],
        shape: shape ?? DEFAULT_NODE_SHAPE,
        ...(labels === undefined ? {} : { label: labels }),
        layout: {
          ...layout,
          minimumSize: layout?.minimumSize ?? DEFAULT_NODE_MINIMUM_SIZE,
          padding: 0,
          margin: 0,
        },
      };
    }),
  };
};
