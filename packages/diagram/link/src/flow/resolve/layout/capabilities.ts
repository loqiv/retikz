import { RetikzLinkError, RetikzLinkErrorCode } from '../../../errors';
import type { FlowLayoutDefinition } from '../../contract';
import type { IRFlowRouting } from '../../schemas';
import { findCommonFlowScope } from '../../shared';
import type { CanonicalFlowDiagram, CanonicalFlowEdge, CanonicalFlowElement } from '../types';

type CapabilityEvidence = Readonly<{
  name: string;
  relatedIds: ReadonlyArray<string>;
}>;

type ElementScopeIndex = Readonly<{
  scopes: ReadonlyMap<string, ReadonlyArray<string>>;
  elementsById: ReadonlyMap<string, CanonicalFlowElement>;
}>;

const indexElementScopes = (elements: ReadonlyArray<CanonicalFlowElement>): ElementScopeIndex => {
  const scopes = new Map<string, ReadonlyArray<string>>();
  const elementsById = new Map<string, CanonicalFlowElement>();

  const visit = (items: ReadonlyArray<CanonicalFlowElement>, ancestors: ReadonlyArray<string>): void => {
    for (const element of items) {
      scopes.set(element.id, ancestors);
      elementsById.set(element.id, element);
      if (element.type !== 'node') visit(element.elements, [...ancestors, element.id]);
    }
  };

  visit(elements, []);

  return { scopes, elementsById };
};

const hasDirectedCycle = (diagramEdges: ReadonlyArray<CanonicalFlowEdge>): boolean => {
  const edges = new Map<string, Array<string>>();

  const addEdge = (source: string, target: string): void => {
    const targets = edges.get(source) ?? [];
    targets.push(target);
    edges.set(source, targets);
  };

  for (const edge of diagramEdges) {
    const direction = edge.direction;
    if (direction === 'forward') addEdge(edge.sourceEndpoint.id, edge.targetEndpoint.id);
    if (direction === 'reverse') addEdge(edge.targetEndpoint.id, edge.sourceEndpoint.id);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;

    visiting.add(id);

    for (const target of edges.get(id) ?? []) {
      if (visit(target)) return true;
    }

    visiting.delete(id);
    visited.add(id);

    return false;
  };

  return [...edges.keys()].some(visit);
};

const pushEvidence = (evidence: Array<CapabilityEvidence>, name: string, relatedIds: ReadonlyArray<string>): void => {
  if (evidence.some(item => item.name === name)) return;
  evidence.push({ name, relatedIds });
};

const inheritedRoutingForScope = (
  rootRouting: IRFlowRouting | undefined,
  scopeId: string | undefined,
  sourceScopes: ReadonlyArray<string>,
  elementsById: ReadonlyMap<string, CanonicalFlowElement>,
) => {
  if (scopeId === undefined) return rootRouting;

  const scopeIndex = sourceScopes.indexOf(scopeId);

  for (let index = scopeIndex; index >= 0; index -= 1) {
    const element = elementsById.get(sourceScopes[index]);
    if (element?.type === 'group' && element.routing !== undefined) return element.routing;
  }

  return rootRouting;
};

/** 根据规范 Flow 模型分析本次编译实际依赖的布局能力项与涉及元素 */
const deriveFlowLayoutCapabilities = (
  definition: FlowLayoutDefinition,
  diagram: CanonicalFlowDiagram,
): ReadonlyArray<CapabilityEvidence> => {
  const caps = definition.capabilities;
  const evidence: Array<CapabilityEvidence> = [];
  const index = indexElementScopes(diagram.elements);
  if (!caps.compoundScopes) {
    const scopeIds = [...index.elementsById].filter(([, element]) => element.type !== 'node').map(([id]) => id);
    if (scopeIds.length > 0) pushEvidence(evidence, 'compoundScopes', scopeIds);
  }

  for (const element of index.elementsById.values()) {
    if (element.type === 'layout' && !caps.placementKinds.includes(element.source.kind)) {
      pushEvidence(evidence, `placement:${element.source.kind}`, [element.id]);
    }
  }

  const checkParallel = !caps.parallelRelations;
  const unorderedPairs = checkParallel
    ? new Map<string, Readonly<{ count: number; relatedIds: ReadonlyArray<string> }>>()
    : undefined;

  for (const edge of diagram.edges) {
    const edgeEndpointIds = [edge.sourceEndpoint.id, edge.targetEndpoint.id];
    if (
      !caps.endpointPlacement &&
      [edge.sourceEndpoint, edge.targetEndpoint].some(
        endpoint => endpoint.side !== undefined || endpoint.anchor !== undefined || endpoint.overlap === 'separate',
      )
    )
      pushEvidence(evidence, 'endpointPlacement', edgeEndpointIds);

    const sourceScopes = index.scopes.get(edge.sourceEndpoint.id) ?? [];
    const targetScopes = index.scopes.get(edge.targetEndpoint.id) ?? [];
    if (!caps.groupEndpoints) {
      const sourceElement = index.elementsById.get(edge.sourceEndpoint.id);
      const targetElement = index.elementsById.get(edge.targetEndpoint.id);
      if (sourceElement?.type === 'group' || targetElement?.type === 'group') {
        pushEvidence(evidence, 'groupEndpoints', edgeEndpointIds);
      }
    }

    if (!caps.crossScopeRelations) {
      const sourceOwner = sourceScopes.at(-1);
      const targetOwner = targetScopes.at(-1);
      if (sourceOwner !== targetOwner) {
        pushEvidence(evidence, 'crossScopeRelations', edgeEndpointIds);
      }
    }

    if (!caps.selfLoops && edge.sourceEndpoint.id === edge.targetEndpoint.id) {
      pushEvidence(evidence, 'selfLoops', edgeEndpointIds);
    }

    if (!caps.relationLabels && edge.source.label !== undefined) {
      pushEvidence(evidence, 'relationLabels', edgeEndpointIds);
    }
    const direction = edge.direction;
    if (!caps.relationDirections.includes(direction)) {
      pushEvidence(evidence, `direction:${direction}`, edgeEndpointIds);
    }

    const scopeId = findCommonFlowScope(sourceScopes, targetScopes);
    const scopeRouting = inheritedRoutingForScope(diagram.routing, scopeId, sourceScopes, index.elementsById);
    const routingKind = edge.routing?.kind ?? scopeRouting?.kind ?? definition.defaults.routing.kind;
    const routingCapability = caps.routing.find(item => item.kind === routingKind);
    if (routingCapability === undefined) {
      pushEvidence(evidence, `routing:${routingKind}`, edgeEndpointIds);
    }

    if (routingCapability !== undefined && 'modes' in routingCapability) {
      const authored = edge.routing;
      const mode = authored !== undefined && ('control' in authored || 'control1' in authored) ? 'explicit' : 'auto';
      if (!routingCapability.modes.includes(mode))
        pushEvidence(evidence, `routing:${routingKind}:${mode}`, edgeEndpointIds);
    }

    if (unorderedPairs !== undefined) {
      const pair = JSON.stringify([edge.sourceEndpoint.id, edge.targetEndpoint.id].sort());
      const pairEdges = unorderedPairs.get(pair);
      unorderedPairs.set(pair, { count: (pairEdges?.count ?? 0) + 1, relatedIds: edgeEndpointIds });
    }
  }

  if (unorderedPairs !== undefined) {
    const parallel = [...unorderedPairs.values()].find(item => item.count > 1);
    if (parallel !== undefined) pushEvidence(evidence, 'parallelRelations', parallel.relatedIds);
  }
  if (!caps.cycles && hasDirectedCycle(diagram.edges)) {
    pushEvidence(
      evidence,
      'cycles',
      diagram.edges
        .filter(edge => edge.direction === 'forward' || edge.direction === 'reverse')
        .flatMap(edge => [edge.sourceEndpoint.id, edge.targetEndpoint.id]),
    );
  }

  return evidence;
};

/** 在调用布局回调前校验选定的 `FlowLayoutDefinition` 覆盖当前流程图所需的全部结构、方向与路由能力。存在未支持能力项时抛出 `RetikzLinkError` */
export const assertFlowLayoutCapabilities = (definition: FlowLayoutDefinition, diagram: CanonicalFlowDiagram): void => {
  const required = deriveFlowLayoutCapabilities(definition, diagram);
  const unsupported = required.filter(requirement => {
    const capability = requirement.name;
    if (capability.startsWith('direction:') || capability.startsWith('routing:') || capability.startsWith('placement:'))
      return true;

    return !definition.capabilities[
      capability as keyof Omit<typeof definition.capabilities, 'relationDirections' | 'routing' | 'placementKinds'>
    ];
  });
  if (unsupported.length === 0) return;

  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowLayoutCapabilityUnsupported,
    message: `Flow Layout '${definition.name}' does not support the required capabilities.`,
    details: {
      capability: 'flow-layout',
      definition: definition.name,
      missingCapabilities: unsupported.map(item => item.name),
      relatedIds: [...new Set(unsupported.flatMap(item => item.relatedIds))],
    },
  });
};
