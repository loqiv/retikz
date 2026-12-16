import type {
  FlowDiagramOptions,
  InputFlowEdge,
  InputFlowGroup,
  InputFlowLayout,
  InputFlowNode,
} from '@retikz/link-vanilla/flow';
import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { mapReactItemKey } from '@retikz/react';
import type { FC, ReactElement, ReactNode } from 'react';
import { isValidElement } from 'react';

import type { LinkLayoutHostProps } from '../_link';
import { linkLayoutHostPropKeys, visitLinkChildren } from '../_link';
import { RetikzLinkReactError, RetikzLinkReactErrorCode } from '../errors';
import type { FlowEdgeItem, FlowEdgesProps } from './FlowEdges';
import type { FlowGroupProps } from './FlowGroup';
import type { FlowLayoutProps } from './FlowLayout';
import type { FlowNodeItem, FlowNodesProps } from './FlowNodes';

/** Flow JSX 声明标记组件的种类标识 */
type FlowMarkerKind = 'node' | 'nodes' | 'group' | 'layout' | 'edge' | 'edges';

/**
 * 专用于 `<FlowDiagram>` JSX 树静态收集的声明标记组件类型
 * @template TProps 标记组件接收的属性类型
 */
export type FlowMarkerComponent<TProps> = FC<TProps> & {
  /** 供收集器识别该声明标记语义类别的静态字段 */
  flowMarkerKind: FlowMarkerKind;
};

const markerKindOf = (element: ReactElement): FlowMarkerKind | undefined => {
  if (typeof element.type !== 'function') return undefined;
  return (element.type as Partial<FlowMarkerComponent<unknown>>).flowMarkerKind;
};

const invalidChild = (label: string, child: ReactNode, reason: string): never => {
  const childLabelOf = (receivedChild: ReactNode): string => {
    if (!isValidElement(receivedChild)) return typeof receivedChild;
    if (typeof receivedChild.type === 'string') return receivedChild.type;
    if (typeof receivedChild.type === 'function') {
      const component = receivedChild.type as { displayName?: string; name?: string };
      return component.displayName ?? component.name ?? 'anonymous';
    }

    return 'unknown';
  };

  const received = childLabelOf(child);
  throw new RetikzLinkReactError({
    code: RetikzLinkReactErrorCode.FlowChildInvalid,
    message: `${label} received unsupported child '${received}'.`,
    details: { label, reason, received: [received] },
  });
};

/** 同一容器下单项与批量声明标记的完整清单互斥状态 */
type FlowCollectionMarkerState = {
  hasDeclaration: boolean;
  hasCompleteDeclaration: boolean;
};

/** 登记同类声明标记；标记为 `complete` 的批量清单与同容器内的其他同类声明互斥 */
const registerFlowCollectionMarker = (
  state: FlowCollectionMarkerState,
  isComplete: boolean,
  label: string,
  child: ReactNode,
  reason: 'complete-nodes-conflict' | 'complete-edges-conflict',
): void => {
  if (state.hasCompleteDeclaration || (isComplete && state.hasDeclaration)) invalidChild(label, child, reason);
  state.hasDeclaration = true;
  if (isComplete) state.hasCompleteDeclaration = true;
};

/** 将 `<FlowNodes>` 单项（字符串简写或完整对象）展开为 `InputFlowNode` */
const flowNodeInputOf = (nodeItem: FlowNodeItem): InputFlowNode =>
  typeof nodeItem === 'string' ? { id: nodeItem, text: nodeItem } : nodeItem;

/** 将 `<FlowEdges>` 单项（起止元组简写或完整对象）展开为 `InputFlowEdge` */
const flowEdgeInputOf = (edgeItem: FlowEdgeItem): InputFlowEdge => {
  const isFlowEdgeTuple = (item: FlowEdgeItem): item is readonly [string, string] => Array.isArray(item);
  return isFlowEdgeTuple(edgeItem) ? { source: edgeItem[0], target: edgeItem[1] } : edgeItem;
};

const collectFlowElements = (
  children: ReactNode,
  label: string,
  allowEdges: boolean,
): Readonly<{
  nodes: Array<InputFlowNode>;
  groups: Array<InputFlowGroup>;
  layouts: Array<InputFlowLayout>;
  children: Array<string>;
  edges: Array<InputFlowEdge>;
}> => {
  const nodes: Array<InputFlowNode> = [];
  const groups: Array<InputFlowGroup> = [];
  const layouts: Array<InputFlowLayout> = [];
  const childIds: Array<string> = [];
  const edges: Array<InputFlowEdge> = [];
  const nodeMarkerState: FlowCollectionMarkerState = {
    hasDeclaration: false,
    hasCompleteDeclaration: false,
  };
  const edgeMarkerState: FlowCollectionMarkerState = {
    hasDeclaration: false,
    hasCompleteDeclaration: false,
  };

  visitLinkChildren(children, child => {
    if (!isValidElement(child)) return invalidChild(label, child, 'non-element-child');
    switch (markerKindOf(child)) {
      case 'node': {
        registerFlowCollectionMarker(nodeMarkerState, false, label, child, 'complete-nodes-conflict');
        const node = child.props as InputFlowNode;
        nodes.push(node);
        childIds.push(node.id);
        return;
      }
      case 'nodes': {
        const { items, complete = false } = child.props as FlowNodesProps;
        registerFlowCollectionMarker(nodeMarkerState, complete, label, child, 'complete-nodes-conflict');

        for (const nodeItem of items) {
          const node = flowNodeInputOf(nodeItem);
          nodes.push(node);
          childIds.push(node.id);
        }

        return;
      }
      case 'group': {
        const { children: groupChildren, ...group } = mapReactItemKey(child.props as FlowGroupProps);
        const collected = collectFlowElements(groupChildren, 'FlowGroup', false);
        groups.push({ ...group, children: collected.children }, ...collected.groups);
        layouts.push(...collected.layouts);
        nodes.push(...collected.nodes);
        childIds.push(group.id);
        return;
      }
      case 'layout': {
        const { children: layoutChildren, ...layout } = child.props as FlowLayoutProps;
        const collected = collectFlowElements(layoutChildren, 'FlowLayout', false);
        layouts.push({ ...layout, children: collected.children }, ...collected.layouts);
        groups.push(...collected.groups);
        nodes.push(...collected.nodes);
        childIds.push(layout.id);
        return;
      }
      case 'edge': {
        if (!allowEdges) invalidChild(label, child, 'edge-outside-root');
        registerFlowCollectionMarker(edgeMarkerState, false, label, child, 'complete-edges-conflict');
        edges.push(child.props as InputFlowEdge);
        return;
      }
      case 'edges': {
        if (!allowEdges) invalidChild(label, child, 'edge-outside-root');
        const { items, complete = false } = child.props as FlowEdgesProps;
        registerFlowCollectionMarker(edgeMarkerState, complete, label, child, 'complete-edges-conflict');
        edges.push(...items.map(flowEdgeInputOf));
        return;
      }
      default:
        invalidChild(label, child, 'unknown-flow-marker');
    }
  });

  return { nodes, groups, layouts, edges, children: childIds };
};

/** `<FlowDiagram>` 组件属性，支持独立渲染时的 `<Layout>` 宿主属性与自定义扩展定义 */
export type FlowDiagramProps = Omit<FlowDiagramOptions, 'nodes' | 'groups' | 'layouts' | 'children' | 'edges' | 'key'> &
  ReactItemKeyProps &
  LinkLayoutHostProps &
  Readonly<{
    /** 流程图根级声明节点（`<FlowNode>`、`<FlowNodes>`、`<FlowGroup>`、`<FlowLayout>`、`<FlowEdge>`、`<FlowEdges>` 及 `Fragment`） */
    children?: ReactNode;
  }>;

/**
 * 递归收集 `<FlowDiagram>` 的 JSX 属性与声明标记子节点，组装为 Vanilla `FlowDiagramOptions`
 */
export const collectFlowDiagramInput = (props: FlowDiagramProps, rejectHostProps: boolean): FlowDiagramOptions => {
  const unsupported = rejectHostProps ? linkLayoutHostPropKeys.filter(key => Object.hasOwn(props, key)) : [];
  if (rejectHostProps && unsupported.length > 0) {
    throw new RetikzLinkReactError({
      code: RetikzLinkReactErrorCode.FlowHostPropsInvalid,
      message: `embedded FlowDiagram does not support standalone Layout props: ${unsupported.join(', ')}; move them to the outer <Layout>`,
      details: { label: 'FlowDiagram', reason: 'standalone-host-props-in-embedded-mode', received: unsupported },
    });
  }

  const { children, authoring: _authoring, ...input } = mapReactItemKey(props);
  void _authoring;
  for (const key of linkLayoutHostPropKeys) Reflect.deleteProperty(input, key);

  const collected = collectFlowElements(children, 'FlowDiagram', true);

  return {
    ...input,
    nodes: collected.nodes,
    ...(collected.groups.length === 0 ? {} : { groups: collected.groups }),
    ...(collected.layouts.length === 0 ? {} : { layouts: collected.layouts }),
    ...(collected.edges.length === 0 ? {} : { edges: collected.edges }),
    children: collected.children,
  };
};

/** 将嵌入在 `<Layout>` 内的 `<FlowDiagram>` 属性转换为 Vanilla 嵌入配置 */
export const createFlowDiagramInput = (
  props: Readonly<Record<string, unknown>>,
  _context: ReactInputEmbedContext,
): FlowDiagramOptions => {
  void _context;
  return collectFlowDiagramInput(props, true);
};
