import type { IRTarget } from '@retikz/core';
import type { BoundsRect, Position } from '@retikz/math';
import { curve, DEFAULT_EPSILON } from '@retikz/math';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../../errors';
import type {
  CanonicalFlowLayoutConfig,
  FlowBezierRoute,
  FlowBezierRouting,
  FlowLayoutElementOutput,
  FlowLayoutExecutionContext,
  InputFlowLayoutEdge,
  FlowLayoutEdgeOutput,
  CanonicalFlowRouting,
} from '../../contract';
import { doFlowBoundsOverlap, findFlowCurveObstacleIntervals } from '../../shared';
import type { FlowEdgeEndpoints } from './endpoints';
import type { flowEdgeObstacles } from './geometry';
import { createFlowBezierCurve, flowRouteLabelBounds } from './geometry';

/** 判断一条路由配置是否需要由布局进行自动候选择优（如未指定折点的正交路由、自动贝塞尔或自动弯曲） */
export const isFlowAutomaticRouting = (routing: CanonicalFlowRouting): boolean =>
  routing.kind === 'orthogonal'
    ? routing.turnPosition === undefined
    : routing.kind === 'curve'
      ? routing.control === undefined
      : routing.kind === 'cubic'
        ? routing.control1 === undefined
        : routing.kind === 'bend' &&
          !('outAngle' in routing) &&
          (routing.bendAngle === undefined || routing.bendDirection === undefined);

/** 收集当前关系寻优时需参与避让的其他关系标签预留框（仅纳入固定路由及顺序靠前的已求解自动路由） */
export const flowPriorLabelReservations = (
  edges: ReadonlyArray<InputFlowLayoutEdge>,
  outputs: ReadonlyArray<Omit<FlowLayoutEdgeOutput, 'source' | 'target'>>,
  index: number,
): Array<Readonly<{ id: string; bounds: Readonly<BoundsRect> }>> =>
  outputs.flatMap((output, otherIndex) =>
    otherIndex !== index &&
    output.labelBounds !== undefined &&
    (otherIndex < index || !isFlowAutomaticRouting(edges[otherIndex].routing))
      ? [{ id: `edges[${otherIndex}]`, bounds: output.labelBounds }]
      : [],
  );

/** 抛出可定位至原始关系的贝塞尔路由不可构造错误 */
const unavailable = (relation: InputFlowLayoutEdge, edgeIndex: number): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowBezierRouteUnavailable,
    message: 'Flow Bezier route requires distinct finite endpoint centers and finite controls.',
    details: { path: ['edges', edgeIndex, 'routing'], relatedIds: [relation.source.id, relation.target.id] },
  });
};

const isNumericControlPosition = (target: IRTarget): target is Position => Array.isArray(target);

const resolveBezierControls = (
  controls: ReadonlyArray<IRTarget>,
  relation: InputFlowLayoutEdge,
  edgeIndex: number,
  elements: ReadonlyArray<FlowLayoutElementOutput> | undefined,
  endpoints: FlowEdgeEndpoints | undefined,
  context: FlowLayoutExecutionContext | undefined,
): ReadonlyArray<Readonly<Position>> => {
  if (controls.every(isNumericControlPosition)) return controls;
  if (context === undefined || elements === undefined || endpoints === undefined) {
    return unavailable(relation, edgeIndex);
  }
  const resolved = context.resolveRoutePoints({
    elements,
    source: endpoints.source,
    target: endpoints.target,
    points: controls,
  });
  return resolved.slice(1, 1 + controls.length);
};

/** 构造贝塞尔路由的初始基线：显式控制点（数值或 `IRTarget`）解析后保留，自动模式沿起止连线生成同类型共线基线。自动模式下两端点重合或坐标非有限数时抛出 `RetikzLinkError` */
export const createFlowBezierBaseline = (
  routing: FlowBezierRouting,
  points: FlowBezierRoute['points'],
  relation: InputFlowLayoutEdge,
  edgeIndex: number,
  elements?: ReadonlyArray<FlowLayoutElementOutput>,
  endpoints?: FlowEdgeEndpoints,
  context?: FlowLayoutExecutionContext,
): FlowBezierRoute => {
  const [from, to] = points;
  if (routing.kind === 'curve' && routing.control !== undefined) {
    const [control] = resolveBezierControls([routing.control], relation, edgeIndex, elements, endpoints, context);
    return { kind: routing.kind, control, points };
  }
  if (routing.kind === 'cubic' && routing.control1 !== undefined) {
    const [control1, control2] = resolveBezierControls(
      [routing.control1, routing.control2],
      relation,
      edgeIndex,
      elements,
      endpoints,
      context,
    );
    return { kind: routing.kind, control1, control2, points };
  }

  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (!Number.isFinite(length) || length <= DEFAULT_EPSILON) return unavailable(relation, edgeIndex);

  const along = (parameter: number): Position => [
    from[0] * (1 - parameter) + to[0] * parameter,
    from[1] * (1 - parameter) + to[1] * parameter,
  ];

  return routing.kind === 'curve'
    ? { kind: 'curve', points, control: along(0.5) }
    : { kind: 'cubic', points, control1: along(1 / 3), control2: along(2 / 3) };
};

/** 统计一条贝塞尔参考路线与障碍元素及先序标签的碰撞情况，并收集阻挡矩形供下一轮候选取样 */
export const evaluateFlowBezierConflicts = (
  route: FlowBezierRoute,
  relation: InputFlowLayoutEdge,
  obstacles: ReturnType<typeof flowEdgeObstacles>,
  labels: ReturnType<typeof flowPriorLabelReservations>,
) => {
  const segment = createFlowBezierCurve(route);
  const labelBounds = flowRouteLabelBounds(route, relation);
  const blockers: Array<Readonly<BoundsRect>> = [];
  const relatedIds = new Set<string>();
  let nodes = 0,
    labelConflicts = 0;

  for (const obstacle of obstacles) {
    if (
      findFlowCurveObstacleIntervals(
        segment,
        obstacle.bounds,
        obstacle.id === relation.source.id,
        obstacle.id === relation.target.id,
      ).length > 0
    ) {
      nodes++;
      blockers.push(obstacle.bounds);
      relatedIds.add(obstacle.id);
    }

    if (labelBounds !== undefined && doFlowBoundsOverlap(labelBounds, obstacle.bounds)) {
      labelConflicts++;
      blockers.push(obstacle.bounds);
      relatedIds.add(obstacle.id);
    }
  }

  for (const label of labels) {
    if (findFlowCurveObstacleIntervals(segment, label.bounds).length > 0) {
      labelConflicts++;
      blockers.push(label.bounds);
      relatedIds.add(label.id);
    }

    if (labelBounds !== undefined && doFlowBoundsOverlap(labelBounds, label.bounds)) {
      labelConflicts++;
      blockers.push(label.bounds);
      relatedIds.add(label.id);
    }
  }

  return { nodes, labelConflicts, blockers, relatedIds: [...relatedIds], labelBounds };
};

/** 通过最多两轮有界目标点反求搜索最优自动贝塞尔路线，依次按节点冲突、标签冲突、曲线长度与法向偏移择优 */
export const selectFlowBezierRoute = (
  initial: FlowBezierRoute,
  relation: InputFlowLayoutEdge,
  layout: CanonicalFlowLayoutConfig,
  obstacles: ReturnType<typeof flowEdgeObstacles>,
  labels: ReturnType<typeof flowPriorLabelReservations>,
): Omit<FlowLayoutEdgeOutput, 'source' | 'target'> => {
  const [from, to] = initial.points;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const tangent: Position = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const normal: Position = [tangent[1], -tangent[0]];
  const project = (point: Readonly<Position>, direction: Position): number =>
    (point[0] - from[0]) * direction[0] + (point[1] - from[1]) * direction[1];

  const evaluate = (route: FlowBezierRoute) => {
    const conflicts = evaluateFlowBezierConflicts(route, relation, obstacles, labels);
    const segment = createFlowBezierCurve(route);
    const range = curve.projectedRange(segment, normal);
    const origin = from[0] * normal[0] + from[1] * normal[1];

    return {
      route,
      ...conflicts,
      score: [
        conflicts.nodes,
        conflicts.labelConflicts,
        curve.approximateLength(segment, { sampleCount: 32 }),
        Math.max(Math.abs(range.min - origin), Math.abs(range.max - origin)),
      ],
    };
  };

  let best = evaluate(initial);
  const blockers = new Set<Readonly<BoundsRect>>();

  const consider = (route: FlowBezierRoute): void => {
    const candidate = evaluate(route);
    if (candidate.score.some(value => !Number.isFinite(value))) return;

    const difference = candidate.score.findIndex((value, index) => value !== best.score[index]);
    if (difference >= 0 && candidate.score[difference] < best.score[difference]) best = candidate;
  };

  for (let wave = 0; wave < 2 && (best.nodes > 0 || best.labelConflicts > 0); wave++) {
    for (const box of best.blockers) blockers.add(box);
    const corners = [...blockers].flatMap(
      box =>
        [
          [box.x, box.y],
          [box.x + box.width, box.y],
          [box.x, box.y + box.height],
          [box.x + box.width, box.y + box.height],
        ] satisfies Array<Position>,
    );
    const longitudinal = corners.map(point => project(point, tangent));
    const transverse = corners.map(point => project(point, normal));
    const x = Math.max(
      length / 4,
      Math.min((length * 3) / 4, (Math.min(...longitudinal) + Math.max(...longitudinal)) / 2),
    );
    const clearance = (Math.max(layout.nodeGap, layout.rankGap, 1) / 2) * (wave + 1);

    for (const side of [1, -1]) {
      const y = side === 1 ? Math.max(...transverse) + clearance : Math.min(...transverse) - clearance;

      for (const parameter of [0.25, 0.5, 0.75]) {
        const inverse = 1 - parameter;
        const world = (along: number, across: number): Position => [
          from[0] + along * tangent[0] + across * normal[0],
          from[1] + along * tangent[1] + across * normal[1],
        ];
        if (initial.kind === 'curve') {
          const controlX = (x - parameter * parameter * length) / (2 * inverse * parameter),
            controlY = y / (2 * inverse * parameter);
          const control = world(controlX, controlY);
          if (
            control.every(Number.isFinite) &&
            Math.hypot(controlX, controlY) <= 4 * length &&
            Math.hypot(controlX - length, controlY) <= 4 * length
          )
            consider({ ...initial, control });
          continue;
        }

        for (const [outAngle, inAngle] of [
          [30, -30],
          [60, -60],
          [60, 30],
          [-30, -60],
        ]) {
          const out = (outAngle * side * Math.PI) / 180,
            into = (inAngle * side * Math.PI) / 180;
          const first = 3 * inverse * inverse * parameter,
            second = 3 * inverse * parameter * parameter;
          const ax = first * Math.cos(out),
            ay = first * Math.sin(out),
            bx = -second * Math.cos(into),
            by = -second * Math.sin(into);
          const determinant = ax * by - ay * bx;
          if (Math.abs(determinant) <= DEFAULT_EPSILON) continue;

          const remainderX = x - (second + parameter ** 3) * length;
          const a = (remainderX * by - y * bx) / determinant,
            b = (ax * y - ay * remainderX) / determinant;
          if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0 || a > 4 * length || b > 4 * length)
            continue;

          const control1 = world(a * Math.cos(out), a * Math.sin(out)),
            control2 = world(length - b * Math.cos(into), -b * Math.sin(into));
          if (control1.every(Number.isFinite) && control2.every(Number.isFinite))
            consider({ ...initial, control1, control2 });
        }
      }
    }
  }

  return { route: best.route, ...(best.labelBounds === undefined ? {} : { labelBounds: best.labelBounds }) };
};
