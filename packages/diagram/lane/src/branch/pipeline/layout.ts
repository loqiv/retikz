import { RetikzLaneError, RetikzLaneErrorCode } from '../../errors';
import type { BranchLayoutDefinition, InputBranchLayout, BranchLayoutOutput } from '../contract';

/** 调用 Branch 布局回调并校验节点覆盖、严格推进、主线单轨、路由端点与最小净间距约束。回调失败或输出违反契约时抛出 `RetikzLaneError` */
export const executeBranchLayout = (
  definition: BranchLayoutDefinition,
  input: InputBranchLayout,
): BranchLayoutOutput => {
  let output: BranchLayoutOutput;

  try {
    output = definition.layout({
      ...input,
      branches: input.branches.map(branch => ({ ...branch, nodes: [...branch.nodes] })),
    });
  } catch (cause) {
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.ProviderDefinitionCallbackFailed,
      message: `Branch layout '${definition.name}' failed.`,
      details: { stage: 'layout', definition: definition.name },
      cause,
    });
  }

  const throwBranchLayoutError = (
    reason: string,
    outputPath: Array<string | number>,
    extraDetails: Readonly<Record<string, unknown>> = {},
  ): never => {
    throw new RetikzLaneError({
      code: RetikzLaneErrorCode.BranchLayoutOutputInvalid,
      message: reason,
      details: { stage: 'layout', definition: definition.name, outputPath, ...extraDetails },
    });
  };

  const nodes = new Map(output.nodes.map(node => [node.id, node]));
  if (
    nodes.size !== input.nodes.length ||
    output.nodes.length !== nodes.size ||
    input.nodes.some(node => !nodes.has(node.id))
  ) {
    const expectedIds = new Set(input.nodes.map(node => node.id));
    const missing = input.nodes.filter(node => !nodes.has(node.id)).map(node => node.id);
    const unexpected = output.nodes.filter(node => !expectedIds.has(node.id)).map(node => node.id);
    throwBranchLayoutError('Branch layout must return each node exactly once.', ['nodes'], {
      relatedIds: [...missing, ...unexpected],
      ...(missing.length > 0 ? { missing } : {}),
      ...(unexpected.length > 0 ? { unexpected } : {}),
    });
  }

  const vertical = input.layout.direction === 'down' || input.layout.direction === 'up';
  const sign = input.layout.direction === 'left' || input.layout.direction === 'up' ? -1 : 1;
  output.nodes.forEach((node, index) => {
    if (!node.position.every(Number.isFinite) || !Number.isInteger(node.lane) || node.lane < 0)
      throwBranchLayoutError('Branch node geometry must be finite.', ['nodes', index], { relatedIds: [node.id] });
  });
  const expected = new Set<string>();

  for (const branch of input.branches) {
    const first = nodes.get(branch.nodes[0])!;

    for (const [index, id] of branch.nodes.entries()) {
      const node = nodes.get(id)!;
      if (
        branch.id === input.mainBranch &&
        (node.lane !== first.lane || node.position[vertical ? 0 : 1] !== first.position[vertical ? 0 : 1])
      )
        throwBranchLayoutError('Main branch must remain on one lane.', ['nodes'], { relatedIds: [branch.id, node.id] });

      if (index > 0) {
        const previous = nodes.get(branch.nodes[index - 1])!;
        if ((node.position[vertical ? 1 : 0] - previous.position[vertical ? 1 : 0]) * sign <= 0)
          throwBranchLayoutError('Branch progression must be strict.', ['nodes'], {
            relatedIds: [previous.id, node.id],
          });
        expected.add(JSON.stringify([previous.id, node.id]));
      }
    }
  }

  const seen = new Set<string>();
  output.segments.forEach((segment, index) => {
    const key = JSON.stringify([segment.source, segment.target]);
    if (!expected.has(key) || seen.has(key))
      throwBranchLayoutError('Unexpected or duplicate Branch segment.', ['segments', index], {
        relatedIds: [segment.source, segment.target],
      });
    seen.add(key);
    if (
      segment.points.length < 2 ||
      segment.points.some(point => !point.every(Number.isFinite)) ||
      !Number.isFinite(segment.cornerRadius) ||
      segment.cornerRadius < 0
    )
      throwBranchLayoutError('Branch route geometry must be finite.', ['segments', index], {
        relatedIds: [segment.source, segment.target],
      });

    const source = nodes.get(segment.source)!.position;
    const target = nodes.get(segment.target)!.position;
    if (
      segment.points[0].some((value, axis) => value !== source[axis]) ||
      segment.points.at(-1)!.some((value, axis) => value !== target[axis])
    )
      throwBranchLayoutError('Reference route endpoints must match node positions.', ['segments', index, 'points'], {
        relatedIds: [segment.source, segment.target],
      });
  });
  if (seen.size !== expected.size) {
    const missing = [...expected].filter(key => !seen.has(key));
    throwBranchLayoutError('Branch layout omitted a segment.', ['segments'], { missing });
  }

  for (let index = 0; index < input.nodes.length; index += 1)
    for (let other = index + 1; other < input.nodes.length; other += 1) {
      const a = input.nodes[index];
      const b = input.nodes[other];
      const ap = nodes.get(a.id)!;
      const bp = nodes.get(b.id)!;
      const gapX = Math.max(
        bp.position[0] + b.visualBounds.x - ap.position[0] - a.visualBounds.x - a.visualBounds.width,
        ap.position[0] + a.visualBounds.x - bp.position[0] - b.visualBounds.x - b.visualBounds.width,
      );
      const gapY = Math.max(
        bp.position[1] + b.visualBounds.y - ap.position[1] - a.visualBounds.y - a.visualBounds.height,
        ap.position[1] + a.visualBounds.y - bp.position[1] - b.visualBounds.y - b.visualBounds.height,
      );
      const gap = ap.lane === bp.lane ? (vertical ? gapY : gapX) : vertical ? gapX : gapY;
      const requiredGap = ap.lane === bp.lane ? input.layout.nodeGap : input.layout.laneGap;
      if (gap + 1e-8 < requiredGap)
        throwBranchLayoutError('Branch node occupancy violates net gaps.', ['nodes'], {
          relatedIds: [a.id, b.id],
          received: gap,
          expected: requiredGap,
        });
    }

  return output;
};
