import { RetikzDiagramError, RetikzDiagramErrorCode } from '../../errors';
import type { IRBranchDiagram } from '../schema';
import { BranchLayoutIntentSchema, BranchNodeLayoutSchema, BranchNodeSchema } from '../schema';
import type { CanonicalBranchDiagram } from './types';

const DEFAULT_NODE_SHAPE = BranchNodeSchema.shape.shape.parse(undefined);
const DEFAULT_NODE_MINIMUM_SIZE = BranchNodeLayoutSchema.shape.minimumSize.parse(undefined);

const DEFAULT_BRANCH_LAYOUT = BranchLayoutIntentSchema.parse({});

/**
 * 校验分支图的节点与分支引用完整性，并按声明顺序稳定拓扑排序节点
 * @param source 待解析的分支图 IR
 * @returns 包含拓扑排序节点与完整布局参数的规范分支图
 * @throws {RetikzDiagramError} 节点或分支 `id` 重复、引用缺失或存在未引用节点时抛出 `DIAGRAM_BRANCH_REFERENCE_INVALID`；分支内节点重复或存在拓扑环时抛出 `DIAGRAM_BRANCH_TOPOLOGY_INVALID`
 */
export const resolveBranchDiagram = (source: IRBranchDiagram): CanonicalBranchDiagram => {
  const throwBranchResolveError = (message: string, path: Array<string | number>, topology = false): never => {
    throw new RetikzDiagramError({
      code: topology ? RetikzDiagramErrorCode.BranchTopologyInvalid : RetikzDiagramErrorCode.BranchReferenceInvalid,
      message,
      details: { stage: 'resolve', path },
    });
  };

  const byId = new Map(source.nodes.map(node => [node.id, node]));
  if (byId.size !== source.nodes.length) throwBranchResolveError('Branch node ids must be unique.', ['nodes']);

  const branches = new Set<string>();
  const used = new Set<string>();
  const edges = new Map(source.nodes.map(node => [node.id, new Set<string>()]));
  const indegree = new Map(source.nodes.map(node => [node.id, 0]));
  source.branches.forEach((branch, index) => {
    if (branches.has(branch.id)) throwBranchResolveError('Branch ids must be unique.', ['branches', index, 'id']);
    branches.add(branch.id);
    const members = new Set<string>();
    branch.nodes.forEach((id, memberIndex) => {
      const path = ['branches', index, 'nodes', memberIndex];
      if (!byId.has(id)) throwBranchResolveError(`Unknown Branch node '${id}'.`, path);
      if (members.has(id)) throwBranchResolveError(`Repeated node '${id}' in a branch.`, path, true);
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

  if (source.mainBranch !== undefined && !branches.has(source.mainBranch))
    throwBranchResolveError('Unknown mainBranch.', ['mainBranch']);
  source.nodes.forEach((node, index) => {
    if (!used.has(node.id)) throwBranchResolveError(`Unused Branch node '${node.id}'.`, ['nodes', index]);
  });

  const order: Array<string> = [];
  const remaining = new Set(byId.keys());

  while (remaining.size > 0) {
    const id = source.nodes.find(node => remaining.has(node.id) && indegree.get(node.id) === 0)?.id;
    if (id === undefined) return throwBranchResolveError('Branch progression must be acyclic.', ['branches'], true);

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
