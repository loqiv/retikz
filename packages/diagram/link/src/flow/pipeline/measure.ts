import type { CompositeLayoutContext, IRNode } from '@retikz/core';
import { resolveBoxSpacing } from '@retikz/core';

import { measureGroupShell } from '../../_link';
import { selectDiagramPart, visualOf } from '../../_link/foundation/flex';
import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type {
  CanonicalFlowLayoutConfig,
  FlowLayoutDefaults,
  FlowLayoutDefinition,
  InputFlowLayoutElement,
  InputFlowLayoutLeaf,
  InputFlowLayoutEdge,
} from '../contract';
import type { CanonicalFlowDiagram, CanonicalFlowEdge, CanonicalFlowElement, CanonicalFlowNode } from '../resolve';
import { resolveFlowLayout, resolveFlowPlacement } from '../resolve';
import type { IRFlowLayout } from '../schemas';
import { findCommonFlowScope } from '../shared';
import { allocateFlowGroupHeights } from './container-height';
import { allocateFlowContainerWidths } from './container-width';
import type { FlowElementMeasurement, FlowMeasurement } from './types';

type MeasurementState = {
  nodeContexts: Map<string, CompositeLayoutContext>;
  elementMeasurements: Map<string, FlowElementMeasurement>;
  resolvedLayoutMap: Map<string, CanonicalFlowLayoutConfig>;
  scopePaths: Map<string, ReadonlyArray<string>>;
};

/** 探测单个节点的自然尺寸与外边距，并将最终采用的 Core Node IR 与探测结果写入测量状态 */
const measureNode = (
  element: CanonicalFlowNode,
  node: IRNode,
  context: CompositeLayoutContext,
  state: MeasurementState,
): InputFlowLayoutLeaf => {
  const child: IRNode = { ...node, position: [0, 0] };
  const selected = selectDiagramPart(context, JSON.stringify(['node', element.id, node.layout?.width]), child);
  const probe = { allocationBounds: context.getAllocationBounds(selected), visualBounds: visualOf(context, selected) };
  const margin = resolveBoxSpacing(node.layout?.margin, 0, context.theme.tokens.spacing);
  state.elementMeasurements.set(element.id, { node, probe });
  state.nodeContexts.set(element.id, context);

  return {
    kind: 'leaf',
    id: element.id,
    ...(element.rank === undefined ? {} : { rank: element.rank }),
    size: { width: probe.allocationBounds.width, height: probe.allocationBounds.height },
    margin,
  };
};

/** 对设置了 `itemWidth: 'match-largest'` 的固定排列容器，按最大自然可见宽度统一重测其直接节点子项 */
const applyLayoutItemWidth = (
  itemWidth: IRFlowLayout['itemWidth'],
  elements: ReadonlyArray<CanonicalFlowElement>,
  measuredElements: ReadonlyArray<InputFlowLayoutElement>,
  context: CompositeLayoutContext,
  state: MeasurementState,
): ReadonlyArray<InputFlowLayoutElement> => {
  if (itemWidth !== 'match-largest') return measuredElements;

  const leafMeasurements = elements.flatMap(element => {
    if (element.type !== 'node') return [];
    const measurement = state.elementMeasurements.get(element.id);
    return measurement !== undefined && 'probe' in measurement ? [{ element, measurement }] : [];
  });
  const targetWidth = Math.max(...leafMeasurements.map(({ measurement }) => measurement.probe.visualBounds.width), 0);
  if (leafMeasurements.length === 0) return measuredElements;

  return measuredElements.map((measured, index) => {
    const element = elements[index];
    if (element.type !== 'node') return measured;

    const node: IRNode = {
      ...element.node,
      layout: { ...element.node.layout, width: targetWidth },
    };

    return measureNode(element, node, context, state);
  });
};

const measureFailure = (element: CanonicalFlowElement | CanonicalFlowEdge, cause: unknown): never => {
  if (cause instanceof RetikzLinkError) throw cause;
  const isElement = 'type' in element;
  const relatedIds = isElement ? [element.id] : [element.sourceEndpoint.id, element.targetEndpoint.id];
  const label = isElement ? `${element.type} '${element.id}'` : `edge at ${element.path.join('.')}`;
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowMeasurementFailed,
    message: `Flow ${label} could not be measured.`,
    details: {
      stage: 'measure',
      path: element.path,
      relatedIds,
      providerKey: `link.${isElement ? element.type : 'edge'}`,
    },
    cause,
  });
};

const measureEdgeLabel = (
  edge: CanonicalFlowEdge,
  context: CompositeLayoutContext,
): Readonly<{ width: number; height: number }> | undefined => {
  if (edge.source.label === undefined) return undefined;

  try {
    const label = edge.source.label;
    const fullLabel = typeof label === 'object' && !Array.isArray(label) ? label : undefined;
    const textColor = fullLabel?.textColor ?? edge.labelTextForeground;
    const font =
      edge.labelFont === undefined && fullLabel?.font === undefined
        ? undefined
        : { ...edge.labelFont, ...fullLabel?.font };
    const opacity = fullLabel?.opacity ?? edge.labelOpacity;
    const labelNode: IRNode = {
      type: 'node',
      position: [0, 0],
      shape: 'rectangle',
      scale: 1,
      rotate: 0,
      text: typeof label === 'object' && !Array.isArray(label) ? label.text : label,
      style: {
        fill: 'none',
        stroke: 'none',
        strokeWidth: 0,
        ...(textColor === undefined ? {} : { textColor }),
        ...(font === undefined ? {} : { font }),
        ...(opacity === undefined ? {} : { opacity }),
      },
      layout: {
        padding: 0,
        margin: 0,
        minimumSize: 0,
        maxTextWidth: fullLabel?.maxTextWidth,
        lineHeight: fullLabel?.lineHeight,
      },
    };

    return context.getSlotSize(selectDiagramPart(context, 'label:' + JSON.stringify(edge.path), labelNode));
  } catch (cause) {
    return measureFailure(edge, cause);
  }
};

const measureElements = (
  elements: ReadonlyArray<CanonicalFlowElement>,
  context: CompositeLayoutContext,
  defaults: FlowLayoutDefaults,
  inheritedLayout: CanonicalFlowLayoutConfig,
  inheritedNodeGap: number | undefined,
  ancestorScopeIds: ReadonlyArray<string>,
  state: MeasurementState,
  fixedWidth?: number,
): ReadonlyArray<InputFlowLayoutElement> =>
  elements.map(element => {
    state.scopePaths.set(element.id, ancestorScopeIds);
    if (element.type !== 'node') {
      try {
        const nextNodeGap = element.layout.nodeGap ?? inheritedNodeGap;
        const resolvedLayout = resolveFlowLayout(
          defaults,
          element.layout,
          inheritedLayout,
          element.type === 'group' ? element.routing : undefined,
        );
        const shell =
          element.type === 'group'
            ? measureGroupShell(element.shell, context)
            : {
                minimumSize: { width: 0, height: 0 },
                contentInsets: { top: 0, right: 0, bottom: 0, left: 0 },
              };
        state.resolvedLayoutMap.set(element.id, resolvedLayout);
        state.elementMeasurements.set(element.id, { contentInsets: shell.contentInsets });

        const measuredElements = measureElements(
          element.elements,
          element.type === 'group' ? context.withScope(element.shell) : context,
          defaults,
          resolvedLayout,
          nextNodeGap,
          [...ancestorScopeIds, element.id],
          state,
          element.type === 'layout' && typeof element.source.itemWidth === 'number'
            ? element.source.itemWidth
            : undefined,
        );
        if (element.type === 'layout') {
          const finalElements = applyLayoutItemWidth(
            element.source.itemWidth,
            element.elements,
            measuredElements,
            context,
            state,
          );
          return {
            kind: 'layout',
            id: element.id,
            ...(element.rank === undefined ? {} : { rank: element.rank }),
            layout: resolvedLayout,
            placement: resolveFlowPlacement(element.source, nextNodeGap, defaults.placementGap),
            elements: finalElements,
          };
        }

        return {
          kind: 'group',
          id: element.id,
          ...(element.rank === undefined ? {} : { rank: element.rank }),
          minimumSize: shell.minimumSize,
          contentInsets: shell.contentInsets,
          layout: resolvedLayout,
          elements: measuredElements,
        };
      } catch (cause) {
        return measureFailure(element, cause);
      }
    }

    try {
      return measureNode(
        element,
        fixedWidth === undefined
          ? element.node
          : { ...element.node, layout: { ...element.node.layout, width: fixedWidth } },
        context,
        state,
      );
    } catch (cause) {
      return measureFailure(element, cause);
    }
  });

const edgeInputs = (
  edges: ReadonlyArray<CanonicalFlowEdge>,
  context: CompositeLayoutContext,
  defaults: FlowLayoutDefaults,
  rootLayout: CanonicalFlowLayoutConfig,
  state: MeasurementState,
): ReadonlyArray<InputFlowLayoutEdge> =>
  edges.map(edge => {
    const sourceScopes = state.scopePaths.get(edge.sourceEndpoint.id) ?? [];
    const targetScopes = state.scopePaths.get(edge.targetEndpoint.id) ?? [];
    const scopeId = findCommonFlowScope(sourceScopes, targetScopes);
    const scopeLayout = scopeId === undefined ? rootLayout : (state.resolvedLayoutMap.get(scopeId) ?? rootLayout);
    const routing = resolveFlowLayout(defaults, {}, scopeLayout, edge.routing).routing;
    const labelSize = measureEdgeLabel(edge, context);
    const label = edge.source.label;
    const labelPlacement =
      label !== undefined && typeof label === 'object' && !Array.isArray(label)
        ? (({ text: _text, textColor: _textColor, font: _font, opacity: _opacity, ...geometry }) => geometry)(label)
        : undefined;

    return {
      source: edge.sourceEndpoint,
      target: edge.targetEndpoint,
      direction: edge.direction,
      routing,
      ...(labelSize === undefined ? {} : { labelSize }),
      ...(labelPlacement === undefined ? {} : { labelPlacement }),
    };
  });

/** 测量所有节点、分组外框与边标签尺寸，求解容器宽高对齐约束并生成完整布局计算输入。探测失败或宽高约束不可满足时抛出 `RetikzLinkError` */
export const measureFlowDiagram = (
  diagram: CanonicalFlowDiagram,
  context: CompositeLayoutContext,
  definition: FlowLayoutDefinition,
): FlowMeasurement => {
  const rootLayout = resolveFlowLayout(definition.defaults, diagram.layout, undefined, diagram.routing);
  const state: MeasurementState = {
    elementMeasurements: new Map(),
    resolvedLayoutMap: new Map(),
    scopePaths: new Map(),
    nodeContexts: new Map(),
  };
  const elements = measureElements(
    diagram.elements,
    context,
    definition.defaults,
    rootLayout,
    diagram.layout.nodeGap,
    [],
    state,
  );

  return {
    diagram,
    input: allocateFlowGroupHeights(
      diagram.elements,
      allocateFlowContainerWidths(
        diagram.elements,
        {
          layout: rootLayout,
          elements,
          edges: edgeInputs(diagram.edges, context, definition.defaults, rootLayout, state),
        },
        context,
        (element, width) => {
          try {
            const node: IRNode = { ...element.node, layout: { ...element.node.layout, width } };
            const first = measureNode(element, node, state.nodeContexts.get(element.id)!, state);
            const correction = width - first.size.width;
            const result =
              Math.abs(correction) <= Number.EPSILON * 64 * Math.max(1, width, first.size.width)
                ? first
                : measureNode(
                    element,
                    { ...node, layout: { ...node.layout, width: width + correction } },
                    state.nodeContexts.get(element.id)!,
                    state,
                  );
            if (Math.abs(result.size.width - width) > Number.EPSILON * 64 * Math.max(1, width, result.size.width))
              throw new RetikzLinkError({
                code: RetikzLinkErrorCode.FlowConstraintUnsatisfiable,
                message: `Node '${element.id}' cannot satisfy its allocated width.`,
                details: { path: element.path, relatedIds: [element.id] },
              });

            return result;
          } catch (cause) {
            return measureFailure(element, cause);
          }
        },
      ),
      context,
    ),
    elementMeasurements: state.elementMeasurements,
  };
};
