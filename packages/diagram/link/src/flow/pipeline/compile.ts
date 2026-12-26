import type {
  CompositeDefinition,
  CompositeLayoutContext,
  IRChild,
  IRScope,
  IRTransform,
  LayoutChildHandle,
} from '@retikz/core';
import { RetikzCoreError } from '@retikz/core';
import { intrinsicLayoutProposal } from '@retikz/layout';
import type { Position } from '@retikz/math';

import type { LinkFoundationOutput } from '../../_link';
import { layoutLinkFoundation, buildLinkFoundation, resolveLinkFoundation } from '../../_link';
import { selectDiagramPart } from '../../_link/foundation/flex';
import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type { FlowLayoutDefinition, FlowLayoutElementOutput, FlowLayoutOutput } from '../contract';
import type { FlowDiagramDefinitionRegistries } from '../providers';
import type { CanonicalFlowDiagram, CanonicalFlowElement } from '../resolve';
import { assertFlowLayoutCapabilities, resolveFlowDiagram } from '../resolve';
import type { FlowDiagramArtifact, IRFlowDiagram } from '../schemas';
import { createFlowDiagramArtifact } from './artifact';
import { executeFlowLayout } from './execute-layout';
import { createFlowLayoutExecutionContext } from './layout-placement';
import { materializeFlowDrawing, materializeFlowElements } from './materialize';
import { measureFlowDiagram } from './measure';
import { warnFlowRouteConflicts } from './route-warnings';
import type { FlowMeasurement } from './types';

const flowScopeProps = (source: IRFlowDiagram): Omit<IRScope, 'type' | 'children'> => {
  const {
    namespace: _namespace,
    type: _type,
    presentation: _presentation,
    frame: _frame,
    defaultLink: _defaultLink,
    defaultFlow: _defaultFlow,
    layout: _layout,
    routing: _routing,
    nodes: _nodes,
    groups: _groups,
    layouts: _layouts,
    children: _children,
    edges: _edges,
    ...scope
  } = source;
  void _namespace;
  void _type;
  void _presentation;
  void _frame;
  void _defaultLink;
  void _defaultFlow;
  void _layout;
  void _routing;
  void _nodes;
  void _groups;
  void _layouts;
  void _children;
  void _edges;

  return scope;
};

const materializationFailure = (
  definition: string,
  stage: 'materialize' | 'assemble',
  reason: string,
  cause: unknown,
  context: Readonly<{ path: ReadonlyArray<string | number>; relatedIds?: ReadonlyArray<string> }>,
): never => {
  if (cause instanceof RetikzLinkError) throw cause;
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowMaterializationFailed,
    message: `Flow Diagram could not complete the ${stage} stage: ${reason}`,
    details: {
      stage,
      path: context.path,
      ...(context.relatedIds === undefined ? {} : { relatedIds: context.relatedIds }),
      definition,
      reason,
    },
    cause,
  });
};

/** 为绘图区探测失败提取最具体的输入路径与关联元素列表 */
const drawingFailureContext = (
  diagram: CanonicalFlowDiagram,
  drawingChildren: ReadonlyArray<IRChild>,
  context: CompositeLayoutContext,
): Readonly<{ path: ReadonlyArray<string | number>; relatedIds: ReadonlyArray<string> }> => {
  if (diagram.edges.length > 0) {
    if (diagram.edges.length > 1) {
      const elementCount = drawingChildren.length - diagram.edges.length;
      if (elementCount >= 0) {
        const elementChildren = drawingChildren.slice(0, elementCount);
        const elementsProbe = context.tryLayoutChild(
          context.getOrCreateChild('failure:base', () => ({ type: 'scope', children: elementChildren })),
          intrinsicLayoutProposal('natural'),
        );
        if (elementsProbe.kind === 'resolved') {
          for (const [edgeIndex, edge] of diagram.edges.entries()) {
            const edgeProbe = context.tryLayoutChild(
              context.getOrCreateChild('failure:' + edgeIndex, () => ({
                type: 'scope',
                children: [...elementChildren, drawingChildren[elementCount + edgeIndex]],
              })),
              intrinsicLayoutProposal('natural'),
            );
            if (edgeProbe.kind === 'failed') {
              return {
                path: edge.path,
                relatedIds: [edge.source.source.id, edge.source.target.id],
              };
            }
          }
        }
      }
    }

    return {
      path: diagram.edges.length === 1 ? diagram.edges[0].path : [],
      relatedIds: [...new Set(diagram.edges.flatMap(edge => [edge.source.source.id, edge.source.target.id]))],
    };
  }

  const elements = (values: ReadonlyArray<CanonicalFlowElement>): ReadonlyArray<CanonicalFlowElement> =>
    values.flatMap(element => [element, ...(element.type === 'node' ? [] : elements(element.elements))]);
  const authoredElements = elements(diagram.elements);

  return {
    path: authoredElements.length === 1 ? authoredElements[0].path : [],
    relatedIds: authoredElements.map(element => element.id),
  };
};

/** 在当前测量快照上执行布局回调，并提供带按快照缓存的端点与穿点查询能力 */
const layoutMeasuredFlow = (
  transforms: ReadonlyArray<IRTransform> | undefined,
  measurement: FlowMeasurement,
  definition: FlowLayoutDefinition,
  context: CompositeLayoutContext,
) => {
  const queryByFrozenRef = new WeakMap<ReadonlyArray<FlowLayoutElementOutput>, LayoutChildHandle>();
  let queryElementsKey: string | undefined;
  let queryLayout: LayoutChildHandle | undefined;
  const layoutQueryElements = (elements: ReadonlyArray<FlowLayoutElementOutput>): LayoutChildHandle => {
    const frozen = Object.isFrozen(elements);
    if (frozen) {
      const cachedByRef = queryByFrozenRef.get(elements);
      if (cachedByRef !== undefined) return cachedByRef;
    }

    const elementsKey = JSON.stringify(elements);
    if (queryLayout === undefined || queryElementsKey !== elementsKey) {
      const queryScope: IRScope = {
        type: 'scope',
        localNamespace: true,
        ...(transforms === undefined ? {} : { transforms: [...transforms] }),
        children: [materializeFlowElements(measurement, elements)],
      };
      queryLayout = selectDiagramPart(context, 'query:' + elementsKey, queryScope);
      queryElementsKey = elementsKey;
    }
    if (frozen) queryByFrozenRef.set(elements, queryLayout);
    return queryLayout;
  };
  return executeFlowLayout(definition, measurement.input, {
    ...createFlowLayoutExecutionContext(context, measurement.input),
    resolveEndpoint: query => {
      try {
        return context.resolvePathTargets(layoutQueryElements(query.elements), {
          source: query.target,
          points: [],
        }).source;
      } catch (cause) {
        return materializationFailure(definition.name, 'materialize', 'Endpoint boundary query failed.', cause, {
          path: query.origin === undefined ? [] : ['edges', query.origin.edgeIndex, query.origin.end],
          relatedIds: [query.target.id],
        });
      }
    },
    resolveRoutePoints: query => {
      try {
        const resolved = context.resolvePathTargets(layoutQueryElements(query.elements), {
          source: query.source,
          points: [...query.points, query.target],
        });
        return [resolved.source, ...resolved.points];
      } catch (cause) {
        const index = measurement.input.edges.findIndex(relation => {
          if (relation.source.id !== query.source.id || relation.target.id !== query.target.id) return false;
          if (relation.routing.kind === 'smooth') {
            return JSON.stringify(relation.routing.points) === JSON.stringify(query.points);
          }
          if (relation.routing.kind === 'curve' && relation.routing.control !== undefined) {
            return JSON.stringify([relation.routing.control]) === JSON.stringify(query.points);
          }
          if (relation.routing.kind === 'cubic' && relation.routing.control1 !== undefined) {
            return (
              JSON.stringify([relation.routing.control1, relation.routing.control2]) === JSON.stringify(query.points)
            );
          }
          return false;
        });
        const matchedRouting = index < 0 ? undefined : measurement.input.edges[index].routing;
        const queryPath = cause instanceof RetikzCoreError ? cause.details?.path : undefined;
        const pointMatch = typeof queryPath === 'string' ? /^points\[(\d+)\]$/.exec(queryPath) : null;
        const pointIndex = pointMatch === null ? undefined : Number(pointMatch[1]);
        const targetFieldPath =
          matchedRouting?.kind === 'curve'
            ? ['routing', 'control']
            : matchedRouting?.kind === 'cubic'
              ? ['routing', pointIndex === 1 ? 'control2' : 'control1']
              : ['routing', 'points', ...(pointIndex === undefined ? [] : [pointIndex])];

        return materializationFailure(
          definition.name,
          'materialize',
          matchedRouting?.kind === 'curve' || matchedRouting?.kind === 'cubic'
            ? 'Bezier control point query failed.'
            : 'Smooth waypoint query failed.',
          cause,
          {
            path:
              index < 0
                ? []
                : queryPath === 'source'
                  ? ['edges', index, 'source']
                  : pointIndex === query.points.length
                    ? ['edges', index, 'target']
                    : ['edges', index, ...targetFieldPath],
            relatedIds: [query.source.id, query.target.id],
          },
        );
      }
    },
  });
};

type FlowComposite = CompositeDefinition<IRFlowDiagram, IRFlowDiagram, FlowOutput, string, string, FlowDiagramArtifact>;

/**
 * 创建 Flow 流程图的编译回调，串联解析、能力检查、测量、布局求解、诊断、Core 物化、外框装配与产物生成
 */
export const createLayoutFlowDiagram =
  (options: FlowDiagramDefinitionRegistries): FlowComposite['layout'] =>
  (source, request, context) => {
    context = context.withScope(source);
    const definition = options.flowLayouts.defaultLayout;
    const diagram = resolveFlowDiagram(source, {
      theme: context.theme,
      withTheme: theme => context.withTheme(theme),
      flowThemeDefinitions: options.flowThemeDefinitions,
    });
    assertFlowLayoutCapabilities(definition, diagram);

    const measurement = measureFlowDiagram(diagram, context, definition);
    const output = layoutMeasuredFlow(source.transforms, measurement, definition, context);

    const drawing = materializeFlowDrawing(measurement, output);
    let drawingProbe: LayoutChildHandle;

    try {
      drawingProbe = selectDiagramPart(context, 'drawing', drawing);
    } catch (cause) {
      return materializationFailure(
        definition.name,
        'materialize',
        'Render-ready Flow drawing probe failed.',
        cause,
        drawingFailureContext(diagram, drawing.children, context),
      );
    }

    const foundationResolution = resolveLinkFoundation(
      {
        ...(source.presentation === undefined ? {} : { presentation: source.presentation }),
        ...(source.frame === undefined ? {} : { frame: source.frame }),
        ...(source.defaultLink === undefined ? {} : { defaultLink: source.defaultLink }),
      },
      { theme: context.theme, linkThemeDefinitions: options.linkThemeDefinitions },
    );

    try {
      return layoutLinkFoundation({
        resolution: foundationResolution,
        drawing,
        selected: drawingProbe,
        context,
        request,
        data: { measurement, diagram, output, definition },
      });
    } catch (cause) {
      return materializationFailure(definition.name, 'assemble', 'Link Foundation probe failed.', cause, {
        path: [],
      });
    }
  };

/** Flow 流程图布局阶段透传给输出阶段的面板与求解结果 */
export type FlowOutput = LinkFoundationOutput<{
  measurement: FlowMeasurement;
  diagram: CanonicalFlowDiagram;
  output: FlowLayoutOutput;
  definition: FlowLayoutDefinition;
}>;

/** 按 Flow 流程图选定布局输出路由诊断、外框作用域及可选 `FlowDiagramArtifact` */
export const composeFlowDiagram: FlowComposite['compose'] = (source, { outputInput }, context) => {
  const { measurement, diagram, output, definition } = outputInput.data;
  warnFlowRouteConflicts(measurement, output, (code, message, path) => context.warn(code, message, path));
  const foundation = buildLinkFoundation(outputInput.panel, context);
  let artifact: FlowDiagramArtifact | undefined;
  if (context.shouldCaptureArtifacts) {
    if (
      foundation.drawingOffset === undefined ||
      foundation.regions === undefined ||
      foundation.visualBounds === undefined
    ) {
      return materializationFailure(
        definition.name,
        'assemble',
        'Link Foundation returned no placement regions.',
        new Error('Missing foundation regions'),
        { path: [] },
      );
    }
    const drawingOffset: Position = [foundation.drawingOffset[0], foundation.drawingOffset[1]];
    artifact = createFlowDiagramArtifact({
      definitionName: definition.name,
      frameAllocationBounds: foundation.allocationBounds,
      frameVisualBounds: foundation.visualBounds,
      regions: { ...foundation.regions, drawing: { ...foundation.regions.drawing, origin: drawingOffset } },
      drawingOffset,
      elements: diagram.elements,
      edges: diagram.edges,
      output,
    });
  }
  return {
    children: [context.createScope(flowScopeProps(source), foundation.children)],
    ...(artifact === undefined ? {} : { artifact }),
  };
};
