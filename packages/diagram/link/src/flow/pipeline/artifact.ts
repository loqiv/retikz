import type { BoundsRect, Position } from '@retikz/math';

import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type { FlowLayoutOutput } from '../contract';
import type { CanonicalFlowEdge, CanonicalFlowElement } from '../resolve';
import type {
  FlowArtifactBounds,
  FlowDiagramArtifact,
  FlowEdgeArtifact,
  FlowElementArtifact,
  FlowRouteArtifact,
} from '../schemas';

/** 组装渲染器无关 `FlowDiagramArtifact` 所需的几何、元素、边与布局输出 */
type FlowDiagramArtifactOptions = Readonly<{
  definitionName: string;
  frameAllocationBounds: Readonly<BoundsRect>;
  frameVisualBounds: Readonly<BoundsRect>;
  regions: FlowDiagramArtifact['regions'];
  drawingOffset: Readonly<Position>;
  elements: ReadonlyArray<CanonicalFlowElement>;
  edges: ReadonlyArray<CanonicalFlowEdge>;
  output: FlowLayoutOutput;
}>;

const translateBounds = (bounds: Readonly<BoundsRect>, offset: Readonly<Position>): Readonly<BoundsRect> => ({
  x: bounds.x + offset[0],
  y: bounds.y + offset[1],
  width: bounds.width,
  height: bounds.height,
});

const translateArtifactBounds = (
  allocationBounds: Readonly<BoundsRect>,
  visualBounds: Readonly<BoundsRect>,
  offset: Readonly<Position>,
): FlowArtifactBounds => ({
  allocationBounds: translateBounds(allocationBounds, offset),
  visualBounds: translateBounds(visualBounds, offset),
});

const artifactElements = (
  elements: ReadonlyArray<CanonicalFlowElement>,
  boundsById: ReadonlyMap<string, Readonly<BoundsRect>>,
  drawingOffset: Readonly<Position>,
): Array<FlowElementArtifact> =>
  elements.map(element => {
    const bounds = boundsById.get(element.id);
    if (bounds === undefined) {
      throw new RetikzLinkError({
        code: RetikzLinkErrorCode.FlowMaterializationFailed,
        message: `Flow artifact geometry is missing for '${element.id}'.`,
        details: {
          stage: 'materialize',
          path: element.path,
          relatedIds: [element.id],
          reason: 'artifact element geometry is missing',
        },
      });
    }

    if (element.type !== 'node') {
      return {
        id: element.id,
        kind: element.type,
        bounds: translateBounds(bounds, drawingOffset),
        elements: artifactElements(element.elements, boundsById, drawingOffset),
      };
    }

    return { id: element.id, kind: element.type, bounds: translateBounds(bounds, drawingOffset) };
  });

const artifactEdges = (
  edges: ReadonlyArray<CanonicalFlowEdge>,
  output: FlowLayoutOutput,
  drawingOffset: Readonly<Position>,
): Array<FlowEdgeArtifact> =>
  edges.map((_edge, index) => {
    const geometry = output.edges[index];
    const routing = geometry.route;
    const translatePoint = (point: Readonly<Position>): Position => [
      point[0] + drawingOffset[0],
      point[1] + drawingOffset[1],
    ];
    const route: FlowRouteArtifact =
      routing.kind === 'curve'
        ? {
            ...routing,
            points: [translatePoint(routing.points[0]), translatePoint(routing.points[1])],
            control: translatePoint(routing.control),
          }
        : routing.kind === 'cubic'
          ? {
              ...routing,
              points: [translatePoint(routing.points[0]), translatePoint(routing.points[1])],
              control1: translatePoint(routing.control1),
              control2: translatePoint(routing.control2),
            }
          : routing.kind === 'bend'
            ? {
                ...routing,
                points: [translatePoint(routing.points[0]), translatePoint(routing.points[1])] as [Position, Position],
              }
            : { ...routing, points: routing.points.map(translatePoint) };

    return {
      source: geometry.source,
      target: geometry.target,
      route,
      ...(geometry.labelBounds === undefined
        ? {}
        : { labelReservation: translateBounds(geometry.labelBounds, drawingOffset) }),
    };
  });

/** 将外框装配几何与平移后的元素、边布局结果组装为渲染器无关的 `FlowDiagramArtifact` */
export const createFlowDiagramArtifact = (options: FlowDiagramArtifactOptions): FlowDiagramArtifact => {
  const boundsById = new Map(options.output.elements.map(element => [element.id, element.bounds]));
  return {
    layout: { definition: options.definitionName },
    frame: translateArtifactBounds(options.frameAllocationBounds, options.frameVisualBounds, [0, 0]),
    regions: options.regions,
    elements: artifactElements(options.elements, boundsById, options.drawingOffset),
    edges: artifactEdges(options.edges, options.output, options.drawingOffset),
  };
};
