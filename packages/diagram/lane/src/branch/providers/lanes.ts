import type { Position } from '@retikz/math';

import type { BranchLayoutSegmentOutput } from '../contract';
import { defineBranchLayout } from '../contract';

/** 内置 `lanes` 轨道布局定义，支持主分支单轨对齐、共享节点跨轨合流与稳定拓扑推进 */
export const lanesBranchLayoutDefinition = defineBranchLayout({
  name: 'lanes',
  description: 'Stable topological progression with shared nodes and a continuous main branch.',
  layout: input => {
    const vertical = input.layout.direction === 'down' || input.layout.direction === 'up';
    const reverse = input.layout.direction === 'left' || input.layout.direction === 'up';
    const lanes = new Map<string, number>();
    const main = input.branches.find(branch => branch.id === input.mainBranch);
    const branches = main === undefined ? input.branches : [main, ...input.branches.filter(branch => branch !== main)];
    let nextLane = 0;

    for (const branch of branches) {
      let added = false;

      for (const id of branch.nodes)
        if (!lanes.has(id)) {
          lanes.set(id, nextLane);
          added = true;
        }

      if (added) nextLane += 1;
    }

    const cross = Array.from({ length: nextLane }, () => ({ before: 0, after: 0 }));

    for (const node of input.nodes) {
      const bounds = node.visualBounds;
      const start = vertical ? bounds.x : bounds.y;
      const size = vertical ? bounds.width : bounds.height;
      const lane = cross[lanes.get(node.id)!];
      lane.before = Math.max(lane.before, -start);
      lane.after = Math.max(lane.after, start + size);
    }

    const centers: Array<number> = [];
    cross.forEach((lane, index) =>
      centers.push(
        index === 0 ? lane.before : centers[index - 1] + cross[index - 1].after + input.layout.laneGap + lane.before,
      ),
    );
    let cursor = 0;
    const corridorProgress: Array<number> = [];
    const nodes = input.nodes.map((node, index) => {
      const bounds = node.visualBounds;
      const start = vertical ? bounds.y : bounds.x;
      const size = vertical ? bounds.height : bounds.width;
      const before = reverse ? start + size : -start;
      const after = reverse ? -start : start + size;
      cursor += before;
      const progress = reverse ? -cursor : cursor;
      const lane = lanes.get(node.id)!;
      const position: Position = vertical ? [centers[lane], progress] : [progress, centers[lane]];
      const endCursor = cursor + after;
      if (index < input.nodes.length - 1) {
        const corridorDistance = endCursor + input.layout.nodeGap / 2;
        corridorProgress.push(reverse ? -corridorDistance : corridorDistance);
      }
      cursor = endCursor + input.layout.nodeGap;

      return { id: node.id, position, lane };
    });
    const byId = new Map(nodes.map((node, index) => [node.id, { node, index }]));
    const progressAxis = vertical ? 1 : 0;

    const chooseBendProgress = (fromIndex: number, toIndex: number, fromLane: number, toLane: number): number => {
      const midpoint = (nodes[fromIndex].position[progressAxis] + nodes[toIndex].position[progressAxis]) / 2;
      let firstFromBlocker = toIndex;
      let lastToBlocker = fromIndex;

      for (let index = fromIndex + 1; index < toIndex; index += 1) {
        const lane = nodes[index].lane;
        if (lane === fromLane && firstFromBlocker === toIndex) firstFromBlocker = index;
        if (lane === toLane) lastToBlocker = index;
      }

      const pickClosest = (minIndex: number, maxIndex: number): number => {
        let best = corridorProgress[minIndex];
        let bestDistance = Math.abs(best - midpoint);

        for (let index = minIndex + 1; index <= maxIndex; index += 1) {
          const candidate = corridorProgress[index];
          const distance = Math.abs(candidate - midpoint);
          if (distance < bestDistance) {
            best = candidate;
            bestDistance = distance;
          }
        }

        return best;
      };

      const minCorridor = lastToBlocker;
      const maxCorridor = firstFromBlocker - 1;
      if (minCorridor <= maxCorridor) return pickClosest(minCorridor, maxCorridor);

      let best = corridorProgress[fromIndex];
      let bestHits = Number.POSITIVE_INFINITY;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (let index = fromIndex; index < toIndex; index += 1) {
        let hits = 0;

        for (let nodeIndex = fromIndex + 1; nodeIndex < toIndex; nodeIndex += 1) {
          const lane = nodes[nodeIndex].lane;
          if ((nodeIndex <= index && lane === fromLane) || (nodeIndex > index && lane === toLane)) hits += 1;
        }

        const candidate = corridorProgress[index];
        const distance = Math.abs(candidate - midpoint);
        if (hits < bestHits || (hits === bestHits && distance < bestDistance)) {
          best = candidate;
          bestHits = hits;
          bestDistance = distance;
        }
      }

      return best;
    };

    const seen = new Set<string>();
    const segments: Array<BranchLayoutSegmentOutput> = [];

    for (const branch of input.branches)
      for (let index = 1; index < branch.nodes.length; index += 1) {
        const source = branch.nodes[index - 1];
        const target = branch.nodes[index];
        const key = JSON.stringify([source, target]);
        if (seen.has(key)) continue;

        seen.add(key);
        const fromEntry = byId.get(source)!;
        const toEntry = byId.get(target)!;
        const from = fromEntry.node;
        const to = toEntry.node;
        const bendProgress =
          from.lane === to.lane ? 0 : chooseBendProgress(fromEntry.index, toEntry.index, from.lane, to.lane);
        const bends: Array<Position> =
          from.lane === to.lane
            ? []
            : vertical
              ? [
                  [from.position[0], bendProgress],
                  [to.position[0], bendProgress],
                ]
              : [
                  [bendProgress, from.position[1]],
                  [bendProgress, to.position[1]],
                ];
        segments.push({
          source,
          target,
          points: [from.position, ...bends, to.position],
          cornerRadius: bends.length === 0 ? 0 : 8,
        });
      }

    return { nodes, segments };
  },
});
