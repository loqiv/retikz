import type { CompositeOutputContext } from '@retikz/core';

import type { FlowLayoutOutput } from '../contract';
import {
  evaluateFlowBezierConflicts,
  evaluateFlowOrthogonalConflicts,
  flowBendGeometryFailure,
  flowPriorLabelReservations,
  flowEdgeObstacles,
  flowSmoothConflicts,
  isFlowAutomaticRouting,
  scoreFlowBendNodes,
} from '../providers';
import type { FlowMeasurement } from './types';

/** 检查最终布局输出中各关系参考路由与障碍元素及先序标签的潜在冲突，并通过 `warn` 发布非致命诊断警告 */
export const warnFlowRouteConflicts = (
  measurement: FlowMeasurement,
  output: FlowLayoutOutput,
  warn: CompositeOutputContext['warn'],
) => {
  for (const [index, geometry] of output.edges.entries()) {
    if (geometry.route.kind === 'smooth') {
      const relation = measurement.input.edges[index];
      const conflicts = flowSmoothConflicts(
        geometry.route,
        relation,
        flowEdgeObstacles(measurement.input.elements, output.elements, relation),
      );
      if (conflicts.length > 0)
        warn(
          'FlowSmoothObstacleConflict',
          `Smooth reference curve conflicts with ${conflicts.join(', ')}; keep authored waypoints and inspect the final drawing.`,
          ['edges', index, 'routing', 'points'],
        );
      continue;
    }

    if (geometry.route.kind === 'curve' || geometry.route.kind === 'cubic') {
      const relation = measurement.input.edges[index];
      const conflicts = evaluateFlowBezierConflicts(
        geometry.route,
        relation,
        flowEdgeObstacles(measurement.input.elements, output.elements, relation),
        flowPriorLabelReservations(measurement.input.edges, output.edges, index),
      );
      if (conflicts.nodes > 0 || conflicts.labelConflicts > 0)
        warn(
          isFlowAutomaticRouting(relation.routing) ? 'FlowBezierSearchExhausted' : 'FlowBezierObstacleConflict',
          `Bezier reference geometry conflicts with ${conflicts.relatedIds.join(', ')}; inspect the final drawing.`,
          ['edges', index],
        );
      continue;
    }

    if (geometry.route.kind === 'orthogonal') {
      if (geometry.route.points.length === 2) continue;

      const relation = measurement.input.edges[index];
      const { score } = evaluateFlowOrthogonalConflicts(
        geometry.route,
        relation,
        flowEdgeObstacles(measurement.input.elements, output.elements, relation),
        flowPriorLabelReservations(measurement.input.edges, output.edges, index),
      );
      if (score[0] > 0 || score[2] > 0)
        warn(
          'FlowOrthogonalObstacleConflict',
          'Orthogonal reference route conflicts with nodes or labels; the best available route is retained.',
          ['edges', index],
        );
      continue;
    }

    if (geometry.route.kind !== 'bend') continue;

    const relation = measurement.input.edges[index];
    let conflictCount: number;

    try {
      [conflictCount] = scoreFlowBendNodes(
        geometry.route,
        relation,
        flowEdgeObstacles(measurement.input.elements, output.elements, relation),
      );
    } catch (cause) {
      return flowBendGeometryFailure(index, relation, cause);
    }

    if (conflictCount > 0)
      warn(
        'FlowBendObstacleConflict',
        'Bend reference curve may intersect node bounds; inspect the drawing and adjust routing if needed.',
        measurement.diagram.edges[index].path,
      );
  }
};
