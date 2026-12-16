import type { IRArrowStyle, IRChild, IRPath, IRPathArrow, IRScope, IRStep } from '@retikz/core';
import { resolvePathLabelPlacement } from '@retikz/core';
import type { BoundsRect, Position } from '@retikz/math';

import { createGroupBodyAllocation } from '../../_link';
import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type { FlowLayoutElementOutput, FlowLayoutOutput, FlowLayoutEdgeOutput } from '../contract';
import type { CanonicalFlowEdge, CanonicalFlowElement, CanonicalFlowNode } from '../resolve';
import type { IRFlowEdgeMarker } from '../schemas';
import { FlowEdgeDirection } from '../shared';
import type { FlowElementMeasurement, FlowLeafMeasurement, FlowMeasurement } from './types';

const DEFAULT_EDGE_ARROW: IRArrowStyle = Object.freeze({ shape: 'stealth' });

const resolveMarker = (explicit: IRFlowEdgeMarker | undefined, defaultEnabled: boolean): IRArrowStyle | undefined => {
  if (explicit === false) return undefined;
  if (explicit !== undefined) return explicit;
  return defaultEnabled ? DEFAULT_EDGE_ARROW : undefined;
};

const materializationFailure = (
  label: string,
  path: ReadonlyArray<string | number>,
  reason: string,
  relatedIds: ReadonlyArray<string> = [label],
): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowMaterializationFailed,
    message: `Flow geometry for '${label}' could not be materialized: ${reason}`,
    details: { stage: 'materialize', path, relatedIds, reason },
  });
};

const requireElementBounds = (
  id: string,
  path: ReadonlyArray<string | number>,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
): Readonly<BoundsRect> =>
  boundsById.get(id) ?? materializationFailure(id, path, 'layout output omitted element bounds.');

const requireElementMeasurement = (
  element: CanonicalFlowElement,
  measurements: ReadonlyMap<string, FlowElementMeasurement>,
): FlowElementMeasurement =>
  measurements.get(element.id) ?? materializationFailure(element.id, element.path, 'measurement record is missing.');

const translatedElement = (
  _element: CanonicalFlowNode,
  parentOrigin: Position,
  bounds: Readonly<BoundsRect>,
  measurement: FlowLeafMeasurement,
): IRChild => {
  const localX = bounds.x - parentOrigin[0] - measurement.probe.allocationBounds.x;
  const localY = bounds.y - parentOrigin[1] - measurement.probe.allocationBounds.y;
  return { ...measurement.node, position: [localX, localY] };
};

const materializeElements = (
  elements: ReadonlyArray<CanonicalFlowElement>,
  parentOrigin: Position,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
  measurements: ReadonlyMap<string, FlowElementMeasurement>,
): Array<IRChild> =>
  elements.map(element => {
    const bounds = requireElementBounds(element.id, element.path, boundsById);
    const measurement = requireElementMeasurement(element, measurements);
    if (element.type === 'node') {
      if ('probe' in measurement) return translatedElement(element, parentOrigin, bounds, measurement);
      return materializationFailure(element.id, element.path, 'leaf received Flow scope measurement.');
    }

    if ('probe' in measurement) {
      return materializationFailure(element.id, element.path, 'Flow scope received leaf measurement.');
    }

    const contentWidth = bounds.width - measurement.contentInsets.left - measurement.contentInsets.right;
    const contentHeight = bounds.height - measurement.contentInsets.top - measurement.contentInsets.bottom;
    const contentOrigin: Position = [
      bounds.x + measurement.contentInsets.left,
      bounds.y + measurement.contentInsets.top,
    ];
    const transforms = [
      {
        kind: 'translate' as const,
        x: bounds.x - parentOrigin[0],
        y: bounds.y - parentOrigin[1],
      },
    ];
    if (element.type === 'layout') {
      return {
        type: 'scope',
        transforms,
        children: materializeElements(element.elements, contentOrigin, boundsById, measurements),
      };
    }

    return {
      ...element.shell,
      transforms,
      children: [
        createGroupBodyAllocation({ x: 0, y: 0, width: contentWidth, height: contentHeight }),
        ...materializeElements(element.elements, contentOrigin, boundsById, measurements),
      ],
    };
  });

const materializeEdge = (edge: CanonicalFlowEdge, output: FlowLayoutEdgeOutput): IRPath => {
  const { route: routing, source, target } = output;
  const innerPoints = routing.points.slice(1, -1);
  const labelSource = edge.source.label;
  const rawLabel =
    labelSource === undefined
      ? undefined
      : typeof labelSource === 'object' && !Array.isArray(labelSource)
        ? { ...labelSource, side: resolvePathLabelPlacement(labelSource, true).side }
        : { text: labelSource, side: 'center' as const };
  const label =
    rawLabel === undefined
      ? undefined
      : {
          ...rawLabel,
          ...(rawLabel.textColor === undefined && edge.labelTextForeground !== undefined
            ? { textColor: edge.labelTextForeground }
            : {}),
          ...(rawLabel.opacity === undefined && edge.labelOpacity !== undefined ? { opacity: edge.labelOpacity } : {}),
          ...(rawLabel.font !== undefined || edge.labelFont !== undefined
            ? { font: { ...edge.labelFont, ...rawLabel.font } }
            : {}),
        };
  const bend =
    routing.kind === 'bend'
      ? 'outAngle' in routing
        ? { outAngle: routing.outAngle, inAngle: routing.inAngle, looseness: routing.looseness }
        : { bendDirection: routing.bendDirection, bendAngle: routing.bendAngle }
      : undefined;

  const startMarker = resolveMarker(
    edge.sourceMarker,
    edge.direction === FlowEdgeDirection.Reverse || edge.direction === FlowEdgeDirection.Both,
  );
  const endMarker = resolveMarker(
    edge.targetMarker,
    edge.direction === FlowEdgeDirection.Forward || edge.direction === FlowEdgeDirection.Both,
  );
  const arrow: IRPathArrow | undefined =
    startMarker === undefined && endMarker === undefined
      ? undefined
      : {
          ...(startMarker === undefined ? {} : { start: startMarker }),
          ...(endMarker === undefined ? {} : { end: endMarker }),
        };

  const steps: Array<IRStep> = [
    { type: 'step', kind: 'move', to: source },
    ...(routing.kind === 'smooth'
      ? [
          {
            type: 'step' as const,
            kind: 'smooth' as const,
            points: [...innerPoints.map(point => [point[0], point[1]] as Position), target],
            tension: routing.tension,
          },
        ]
      : routing.kind === 'curve'
        ? [
            {
              type: 'step' as const,
              kind: 'curve' as const,
              to: target,
              control: [...routing.control] as [number, number],
            },
          ]
        : routing.kind === 'cubic'
          ? [
              {
                type: 'step' as const,
                kind: 'cubic' as const,
                to: target,
                control1: [...routing.control1] as [number, number],
                control2: [...routing.control2] as [number, number],
              },
            ]
          : bend !== undefined
            ? [{ type: 'step' as const, kind: 'bend' as const, to: target, ...bend }]
            : [
                ...innerPoints.map(point => ({
                  type: 'step' as const,
                  kind: 'line' as const,
                  to: [point[0], point[1]] as [number, number],
                })),
                { type: 'step' as const, kind: 'line' as const, to: target },
              ]),
  ];

  const style = Object.fromEntries(
    Object.entries(edge.style).filter(([, value]: [string, unknown]) => value !== undefined),
  );

  return {
    type: 'path',
    ...(Object.keys(style).length === 0 ? {} : { style }),
    ...(arrow === undefined ? {} : { arrow }),
    ...('cornerRadius' in routing && routing.cornerRadius > 0 ? { cornerRadius: routing.cornerRadius } : {}),
    ...(label === undefined ? {} : { label }),
    children: steps,
  };
};

/**
 * 将布局确定的元素边界物化为仅包含节点与分组嵌套树的 `IRScope`，供端点查询与最终渲染共用
 */
export const materializeFlowElements = (
  measurement: FlowMeasurement,
  elements: ReadonlyArray<FlowLayoutElementOutput>,
): IRScope => ({
  type: 'scope',
  children: materializeElements(
    measurement.diagram.elements,
    [0, 0],
    new Map(elements.map(element => [element.id, element.bounds])),
    measurement.elementMeasurements,
  ),
});

/**
 * 将已校验的完整 Flow 布局输出（含节点、分组与边路由）物化为 Core `IRScope`
 */
export const materializeFlowDrawing = (measurement: FlowMeasurement, output: FlowLayoutOutput): IRScope => {
  const edges = measurement.diagram.edges.map((edge, edgeIndex) => {
    const edgeOutput = output.edges[edgeIndex];
    return materializeEdge(edge, edgeOutput);
  });
  return {
    type: 'scope',
    children: [...materializeFlowElements(measurement, output.elements).children, ...edges],
  };
};
