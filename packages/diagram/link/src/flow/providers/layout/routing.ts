import type { BendDirection } from '@retikz/core';
import { DEFAULT_EPSILON } from '@retikz/math';

import type {
  CanonicalFlowLayoutConfig,
  FlowBendRoute,
  FlowLayoutElementOutput,
  FlowLayoutExecutionContext,
  FlowLayoutEdgeOutput,
  FlowLayoutRoute,
  InputFlowLayoutComputation,
  InputFlowLayoutElement,
  InputFlowLayoutEdge,
} from '../../contract';
import {
  FLOW_BEND_ANGLES,
  FlowRoutingKind,
  collapseFlowPoints,
  doFlowBoundsOverlap,
  findCommonFlowScope,
  findFlowCurveObstacleIntervals,
} from '../../shared';
import {
  createFlowBezierBaseline,
  flowPriorLabelReservations,
  isFlowAutomaticRouting,
  selectFlowBezierRoute,
} from './bezier';
import { allocateFlowEndpoints, resolveFlowEndpointPosition } from './endpoints';
import {
  createFlowBendCurve,
  flowBendGeometryFailure,
  flowEdgeObstacles,
  flowRouteLabelBounds,
  compactRouteLabelBounds,
  scoreFlowBendNodes,
} from './geometry';
import type { FlowOrthogonalIndex, OrthogonalRoute } from './orthogonal';
import {
  createFlowOrthogonalCandidates,
  createFlowOrthogonalIndex,
  evaluateFlowOrthogonalConflicts,
} from './orthogonal';

type RoutingIndex = Readonly<{
  scopes: ReadonlyMap<string, ReadonlyArray<string>>;
  layouts: ReadonlyMap<string, CanonicalFlowLayoutConfig>;
}>;

const buildRoutingIndex = (elements: ReadonlyArray<InputFlowLayoutElement>): RoutingIndex => {
  const scopes = new Map<string, ReadonlyArray<string>>();
  const layouts = new Map<string, CanonicalFlowLayoutConfig>();

  const visit = (items: ReadonlyArray<InputFlowLayoutElement>, ancestors: ReadonlyArray<string>): void => {
    for (const item of items) {
      scopes.set(item.id, ancestors);
      if (item.kind !== 'leaf') {
        layouts.set(item.id, item.layout);
        visit(item.elements, [...ancestors, item.id]);
      }
    }
  };

  visit(elements, []);

  return { scopes, layouts };
};

/**
 * 基于全部元素的最终根坐标系边界计算所有关系的端点分配、参考路线与标签预留框
 * @param input 已测量的布局计算输入
 * @param elements 全部元素的最终根坐标系布局矩形
 * @param context 布局执行上下文（解析 `smooth` 经过点或显式锚点时必需）
 * @returns 与输入关系顺序一致的路由输出列表
 */
export const routeFlowEdges = (
  input: InputFlowLayoutComputation,
  elements: ReadonlyArray<FlowLayoutElementOutput>,
  context?: FlowLayoutExecutionContext,
): ReadonlyArray<FlowLayoutEdgeOutput> => {
  if (input.edges.length === 0) return [];

  const endpoints = allocateFlowEndpoints(input.edges, elements, context);
  const bounds = new Map(elements.map(element => [element.id, element.bounds]));
  let routingIndex: ReturnType<typeof buildRoutingIndex> | undefined;
  let orthogonalIndex: FlowOrthogonalIndex | undefined;
  const orthogonalCandidates = new Map<number, Array<OrthogonalRoute>>();
  const routed: Array<Omit<FlowLayoutEdgeOutput, 'source' | 'target'>> = input.edges.map((relation, edgeIndex) => {
    const sourceBounds = bounds.get(relation.source.id);
    const targetBounds = bounds.get(relation.target.id);
    if (sourceBounds === undefined || targetBounds === undefined) {
      return { route: { kind: 'straight', points: [] } };
    }

    if (relation.routing.kind === 'smooth') {
      if (context === undefined) return flowBendGeometryFailure(edgeIndex, relation, undefined);

      const route: FlowLayoutRoute = {
        kind: 'smooth',
        tension: relation.routing.tension,
        points: context.resolveRoutePoints({
          elements,
          source: endpoints[edgeIndex].source,
          target: endpoints[edgeIndex].target,
          points: relation.routing.points,
        }),
      };
      const labelBounds = flowRouteLabelBounds(route, relation);

      return { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
    }

    if (relation.routing.kind === 'orthogonal') {
      orthogonalIndex ??= createFlowOrthogonalIndex(input, elements);
      const choices = createFlowOrthogonalCandidates(
        input,
        elements,
        edgeIndex,
        endpoints[edgeIndex],
        context,
        orthogonalIndex,
      );
      orthogonalCandidates.set(edgeIndex, choices);
      const route = choices[0],
        labelBounds = flowRouteLabelBounds(route, relation);
      return { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
    }
    const source = resolveFlowEndpointPosition(endpoints[edgeIndex].source, elements, context, {
      edgeIndex,
      end: 'source',
    });
    const target = resolveFlowEndpointPosition(endpoints[edgeIndex].target, elements, context, {
      edgeIndex,
      end: 'target',
    });
    if (relation.routing.kind === 'curve' || relation.routing.kind === 'cubic') {
      const route = createFlowBezierBaseline(
        relation.routing,
        [source, target],
        relation,
        edgeIndex,
        elements,
        endpoints[edgeIndex],
        context,
      );
      const labelBounds = flowRouteLabelBounds(route, relation);
      return { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
    }

    if (relation.routing.kind === 'bend') {
      const route: FlowLayoutRoute =
        'outAngle' in relation.routing
          ? { ...relation.routing, points: [source, target] }
          : {
              ...relation.routing,
              bendAngle: relation.routing.bendAngle ?? FLOW_BEND_ANGLES[0],
              bendDirection: relation.routing.bendDirection ?? 'left',
              points: [source, target],
            };

      try {
        createFlowBendCurve(route);
        const labelBounds = flowRouteLabelBounds(route, relation);
        return { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
      } catch (cause) {
        return flowBendGeometryFailure(edgeIndex, relation, cause);
      }
    }

    const points =
      relation.routing.kind === 'straight'
        ? [source, target]
        : relation.routing.kind === FlowRoutingKind.HorizontalThenVertical
          ? collapseFlowPoints([source, [target[0], source[1]], target])
          : collapseFlowPoints([source, [source[0], target[1]], target]);
    const route: FlowLayoutRoute = { ...relation.routing, points };
    const labelBounds =
      relation.labelPlacement === undefined
        ? relation.labelSize === undefined
          ? undefined
          : compactRouteLabelBounds(points, relation.labelSize)
        : flowRouteLabelBounds(route, relation);

    return { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
  });

  const isAutomatic = (relation: InputFlowLayoutEdge): boolean => isFlowAutomaticRouting(relation.routing);

  for (const [edgeIndex, relation] of input.edges.entries()) {
    const routing = relation.routing;
    if (routing.kind === 'orthogonal') {
      const candidates = orthogonalCandidates.get(edgeIndex)!;
      const first = candidates[0];
      if (candidates.length <= 1 || first.points.length === 2) continue;

      const obstacles = flowEdgeObstacles(input.elements, elements, relation);
      const labels = flowPriorLabelReservations(input.edges, routed, edgeIndex);
      let best = { route: first, ...evaluateFlowOrthogonalConflicts(first, relation, obstacles, labels) };

      if (best.score[0] > 0 || best.score[1] > 0 || best.score[2] > 0) {
        for (const route of candidates.slice(1)) {
          const candidate = { route, ...evaluateFlowOrthogonalConflicts(route, relation, obstacles, labels) };
          const difference = candidate.score.findIndex(
            (value, scoreIndex) => Math.abs(value - best.score[scoreIndex]) > DEFAULT_EPSILON,
          );
          if (difference >= 0 && candidate.score[difference] < best.score[difference]) {
            best = candidate;
            if (best.score[0] === 0 && best.score[1] === 0 && best.score[2] === 0) break;
          }
        }
      }

      routed[edgeIndex] = {
        route: best.route,
        ...(best.labelBounds === undefined ? {} : { labelBounds: best.labelBounds }),
      };
      continue;
    }

    const initialBezier = routed[edgeIndex].route;
    if (isAutomatic(relation) && (initialBezier.kind === 'curve' || initialBezier.kind === 'cubic')) {
      routingIndex ??= buildRoutingIndex(input.elements);
      const scope = findCommonFlowScope(
        routingIndex.scopes.get(relation.source.id) ?? [],
        routingIndex.scopes.get(relation.target.id) ?? [],
      );
      const scopeLayout = scope === undefined ? input.layout : (routingIndex.layouts.get(scope) ?? input.layout);
      routed[edgeIndex] = selectFlowBezierRoute(
        initialBezier,
        relation,
        scopeLayout,
        flowEdgeObstacles(input.elements, elements, relation),
        flowPriorLabelReservations(input.edges, routed, edgeIndex),
      );
      continue;
    }

    if (!isAutomatic(relation) || routing.kind !== 'bend' || 'outAngle' in routing) continue;

    const initial = routed[edgeIndex].route;
    if (initial.kind !== 'bend' || !('bendAngle' in initial)) continue;

    const obstacles = flowEdgeObstacles(input.elements, elements, relation);
    const otherOutputs = routed.filter(
      (other, otherIndex) =>
        other.labelBounds !== undefined &&
        otherIndex !== edgeIndex &&
        (otherIndex < edgeIndex || !isAutomatic(input.edges[otherIndex])),
    );
    const angles = routing.bendAngle === undefined ? FLOW_BEND_ANGLES : [routing.bendAngle];
    const directions: ReadonlyArray<BendDirection> =
      routing.bendDirection === undefined ? ['left', 'right'] : [routing.bendDirection];

    try {
      let bestNodes: readonly [number, number] | undefined;
      let finalists: Array<FlowBendRoute> = [];

      const canStopAtZeroNodeConflict = relation.labelSize === undefined && otherOutputs.length === 0;
      let stoppedEarly = false;
      for (const bendAngle of angles) {
        for (const bendDirection of directions) {
          const route = { ...initial, bendAngle, bendDirection };
          const nodes = scoreFlowBendNodes(route, relation, obstacles);
          const difference =
            bestNodes === undefined
              ? -1
              : nodes.findIndex((value, scoreIndex) => Math.abs(value - bestNodes![scoreIndex]) > DEFAULT_EPSILON);
          if (bestNodes === undefined || (difference >= 0 && nodes[difference] < bestNodes[difference])) {
            bestNodes = nodes;
            finalists = [route];
            if (canStopAtZeroNodeConflict && nodes[0] === 0 && nodes[1] === 0) {
              stoppedEarly = true;
              break;
            }
          } else if (difference < 0) finalists.push(route);
        }
        if (stoppedEarly) break;
      }

      let bestLabels = Infinity;

      for (const route of finalists) {
        const labelBounds = flowRouteLabelBounds(route, relation);
        let conflicts = 0;

        // 节点评分已决胜时无需计算标签冲突；其预留盒仍作为输出交付
        if (finalists.length > 1) {
          const segment = createFlowBendCurve(route);

          for (const other of otherOutputs) {
            if (findFlowCurveObstacleIntervals(segment, other.labelBounds!).length > 0) conflicts += 1;
            if (labelBounds !== undefined && doFlowBoundsOverlap(labelBounds, other.labelBounds!)) conflicts += 1;
          }

          if (labelBounds !== undefined)
            for (const obstacle of obstacles) if (doFlowBoundsOverlap(labelBounds, obstacle.bounds)) conflicts += 1;
        }

        if (conflicts < bestLabels) {
          bestLabels = conflicts;
          routed[edgeIndex] = { route, ...(labelBounds === undefined ? {} : { labelBounds }) };
        }

        // 候选已按小角度、左侧优先排序，零标签冲突不可能再改善
        if (conflicts === 0) break;
      }
    } catch (cause) {
      flowBendGeometryFailure(edgeIndex, relation, cause);
    }
  }

  return routed.map((output, edgeIndex) => ({ ...output, ...endpoints[edgeIndex] }));
};
