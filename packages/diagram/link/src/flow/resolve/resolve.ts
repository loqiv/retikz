import type { CanonicalTheme, IRNode, IRScopeDefaults, IRShapeValue, IRTarget } from '@retikz/core';
import { resolveTheme, resolveThemeRegistry } from '@retikz/core';
import type { PropertyPath } from '@retikz/foundation';
import { mergeProperties } from '@retikz/foundation';

import type { IRGroupCaptionText, IRLinkGroupShell } from '../../_link';
import { LINK_GROUP_SHELL_TYPE, LINK_NAMESPACE } from '../../_link';
import { RetikzLinkError, RetikzLinkErrorCode } from '../../errors';
import type { FlowLayoutEndpoint, FlowThemeDefinition } from '../contract';
import type {
  IRFlowDefaults,
  IRFlowDefaultsNode,
  IRFlowDiagram,
  IRFlowEdge,
  IRFlowGroup,
  IRFlowLayout,
  IRFlowNode,
} from '../schemas';
import { FlowDiagramSchema, FlowEndpointOverlapSchema } from '../schemas';
import { FlowEdgeDirection } from '../shared';
import {
  mergeFlowDefaults,
  mergeFlowEdgeDefaults,
  mergeFlowLayoutIntent,
  mergeFlowNodeDefaults,
  resolveFlowTheme,
} from './theme';
import type {
  CanonicalFlowDiagram,
  CanonicalFlowEdge,
  CanonicalFlowElement,
  CanonicalFlowGroup,
  CanonicalFlowLayout,
  CanonicalFlowNode,
  FlowResolveContext,
  FlowThemeScope,
} from './types';

const DEFAULT_ENDPOINT_OVERLAP = FlowEndpointOverlapSchema.parse(undefined);

const DEFAULT_FLOW_GROUPS = FlowDiagramSchema.shape.groups.parse(undefined);
const DEFAULT_FLOW_LAYOUTS = FlowDiagramSchema.shape.layouts.parse(undefined);

const DEFAULT_NODE_SHAPE = 'rectangle' as const;
const DEFAULT_NODE_CORNER_RADIUS = 6;
const DEFAULT_NODE_PADDING = 8;

/** 补全默认空数组与根 `children` 后的 Flow 目录输入形态 */
type FlowCatalogSource = Required<Pick<IRFlowDiagram, 'groups' | 'layouts' | 'children'>> & IRFlowDiagram;

type FlowResolveState = Readonly<{
  themeScope: FlowThemeScope;
  flowThemeDefinitions: ReadonlyMap<string, FlowThemeDefinition>;
  inlineDefaults?: IRFlowDefaults;
  scopedNodeDefaults?: IRFlowDefaultsNode;
  defaults: IRFlowDefaults;
  ids: Map<string, PropertyPath>;
  nodes: Map<string, IRFlowNode>;
  groups: Map<string, IRFlowGroup>;
  layouts: Map<string, IRFlowLayout>;
  owners: Map<string, string | undefined>;
}>;

const createFallbackThemeScope = (theme: CanonicalTheme): FlowThemeScope => ({
  theme,
  withTheme: override => createFallbackThemeScope(resolveTheme(theme, override, 'theme', resolveThemeRegistry())),
});

const registerId = (ids: Map<string, PropertyPath>, id: string, path: PropertyPath): void => {
  if (ids.has(id)) {
    throw new RetikzLinkError({
      code: RetikzLinkErrorCode.FlowDuplicateId,
      message: `Flow id '${id}' is duplicated.`,
      details: { path: [...path, 'id'], relatedIds: [id] },
    });
  }

  ids.set(id, path);
};

const registerCatalogs = (source: FlowCatalogSource, state: FlowResolveState): void => {
  source.nodes.forEach((node, nodeIndex) => {
    const path: PropertyPath = ['nodes', nodeIndex];
    registerId(state.ids, node.id, path);
    state.nodes.set(node.id, node);
  });
  source.groups.forEach((group, groupIndex) => {
    const path: PropertyPath = ['groups', groupIndex];
    registerId(state.ids, group.id, path);
    state.groups.set(group.id, group);
  });
  source.layouts.forEach((layout, layoutIndex) => {
    const path: PropertyPath = ['layouts', layoutIndex];
    registerId(state.ids, layout.id, path);
    state.layouts.set(layout.id, layout);
  });
};

const containmentFailure = (
  message: string,
  path: PropertyPath,
  id: string,
  reason: 'duplicate-child' | 'multiple-parents' | 'orphan' | 'self-containment' | 'cycle',
): never => {
  throw new RetikzLinkError({
    code: RetikzLinkErrorCode.FlowContainmentInvalid,
    message,
    details: { path, relatedIds: [id], reason },
  });
};

const registerChildren = (
  state: FlowResolveState,
  children: ReadonlyArray<string>,
  path: PropertyPath,
  ownerId?: string,
): void => {
  children.forEach((childId, childIndex) => {
    const childPath: PropertyPath = [...path, childIndex];
    if (!state.ids.has(childId)) {
      throw new RetikzLinkError({
        code: RetikzLinkErrorCode.FlowReferenceNotFound,
        message: `Flow child '${childId}' is not declared in nodes, groups or layouts.`,
        details: { path: childPath, relatedIds: [childId] },
      });
    }

    if (ownerId === childId) {
      return containmentFailure(
        `Flow scope '${ownerId}' cannot contain itself.`,
        childPath,
        childId,
        'self-containment',
      );
    }

    const previousOwner = state.owners.get(childId);
    if (state.owners.has(childId)) {
      const reason = previousOwner === ownerId ? 'duplicate-child' : 'multiple-parents';
      return containmentFailure(
        reason === 'duplicate-child'
          ? `Flow child '${childId}' is duplicated in one children list.`
          : `Flow child '${childId}' belongs to more than one owner.`,
        childPath,
        childId,
        reason,
      );
    }

    state.owners.set(childId, ownerId);
  });
};

const assertAcyclicScopes = (state: FlowResolveState): void => {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const scopes = [...state.groups.values(), ...state.layouts.values()];

  const visitScope = (scope: IRFlowGroup | IRFlowLayout): void => {
    if (visited.has(scope.id)) return;

    visiting.add(scope.id);
    scope.children.forEach((childId, childIndex) => {
      const childScope = state.groups.get(childId) ?? state.layouts.get(childId);
      if (childScope === undefined) return;
      if (visiting.has(childId)) {
        return containmentFailure(
          `Flow containment contains a cycle through '${childId}'.`,
          [...state.ids.get(scope.id)!, 'children', childIndex],
          childId,
          'cycle',
        );
      }

      visitScope(childScope);
    });
    visiting.delete(scope.id);
    visited.add(scope.id);
  };

  scopes.forEach(visitScope);
};

const assertCompleteContainment = (source: FlowCatalogSource, state: FlowResolveState): void => {
  registerChildren(state, source.children, ['children']);
  source.groups.forEach((group, groupIndex) => {
    registerChildren(state, group.children, ['groups', groupIndex, 'children'], group.id);
  });
  source.layouts.forEach((layout, layoutIndex) => {
    registerChildren(state, layout.children, ['layouts', layoutIndex, 'children'], layout.id);
  });
  assertAcyclicScopes(state);

  for (const [id, path] of state.ids) {
    if (!state.owners.has(id)) {
      containmentFailure(
        `Flow declaration '${id}' is not contained by the root or another Flow scope.`,
        path,
        id,
        'orphan',
      );
    }
  }
};

const applyFlowNodeCornerRadius = (shape: IRShapeValue, cornerRadius: number | undefined): IRShapeValue => {
  if (cornerRadius === undefined) return shape;
  if (shape === 'rectangle' || shape === 'diamond' || shape === 'polygon') {
    return { type: shape, params: { cornerRadius } };
  }
  if (
    typeof shape === 'object' &&
    (shape.type === 'rectangle' || shape.type === 'diamond' || shape.type === 'polygon')
  ) {
    if (shape.params?.cornerRadius !== undefined) return shape;
    return { ...shape, params: { ...shape.params, cornerRadius } };
  }
  return shape;
};

const resolveNodeRecord = (
  source: IRFlowNode,
  path: PropertyPath,
  nodeDefaults: IRFlowDefaultsNode | undefined,
): CanonicalFlowNode => {
  const merged = mergeFlowNodeDefaults(nodeDefaults, {
    ...(source.shape === undefined ? {} : { shape: source.shape }),
    ...(source.cornerRadius === undefined ? {} : { cornerRadius: source.cornerRadius }),
    ...(source.style === undefined ? {} : { style: source.style }),
    ...(source.layout === undefined ? {} : { layout: source.layout }),
  });
  const baseShape = merged?.shape ?? DEFAULT_NODE_SHAPE;
  const cornerRadius = merged?.cornerRadius ?? (baseShape === 'rectangle' ? DEFAULT_NODE_CORNER_RADIUS : undefined);
  const shape = applyFlowNodeCornerRadius(baseShape, cornerRadius);
  const style = merged?.style ?? {};
  const layout = merged?.layout ?? {};
  const nodeLayout = {
    padding: DEFAULT_NODE_PADDING,
    ...layout,
  };
  const node: IRNode = {
    type: 'node',
    id: source.id,
    position: [0, 0],
    shape,
    ...(source.boundary === undefined ? {} : { boundary: source.boundary }),
    scale: 1,
    rotate: 0,
    text: source.text,
    ...(source.labels === undefined ? {} : { label: source.labels }),
    ...(Object.keys(style).length === 0 ? {} : { style }),
    layout: nodeLayout,
    ...(source.meta === undefined ? {} : { meta: source.meta }),
  };

  return {
    type: 'node',
    id: source.id,
    source,
    node,
    ...(source.rank === undefined ? {} : { rank: source.rank }),
    style,
    layout,
    path,
  };
};

/** 从分组标题文本项中剥离正文，仅保留排版与样式覆盖字段 */
const captionFormatting = (value: IRGroupCaptionText | undefined) => {
  if (value === undefined) return undefined;

  const { text: _text, ...formatting } = value;
  void _text;

  return formatting;
};

const groupDefaultsOverrideOf = (source: IRFlowGroup): IRFlowDefaults => {
  const sourceCaption = source.caption;
  const caption =
    sourceCaption === undefined
      ? undefined
      : {
          ...(sourceCaption.side === undefined ? {} : { side: sourceCaption.side }),
          ...(sourceCaption.direction === undefined ? {} : { direction: sourceCaption.direction }),
          ...(sourceCaption.itemGap === undefined ? {} : { itemGap: sourceCaption.itemGap }),
          ...(sourceCaption.bodyGap === undefined ? {} : { bodyGap: sourceCaption.bodyGap }),
          ...('title' in sourceCaption ? { title: captionFormatting(sourceCaption.title) } : {}),
          ...(sourceCaption.description === undefined
            ? {}
            : { description: captionFormatting(sourceCaption.description) }),
        };

  return {
    group: {
      ...(source.padding === undefined ? {} : { padding: source.padding }),
      ...(source.background === undefined ? {} : { background: source.background }),
      ...(source.border === undefined ? {} : { border: source.border }),
      ...(source.cornerRadius === undefined ? {} : { cornerRadius: source.cornerRadius }),
      ...(caption === undefined ? {} : { caption }),
    },
  };
};

/** 提取 Group Scope `defaults` 中面向节点的样式与几何覆盖，避免 Flow 节点默认基线遮蔽祖先 Group defaults */
const scopeNodeDefaultsOverride = (defaults: IRScopeDefaults): IRFlowDefaultsNode | undefined => {
  const sharedStyle = defaults.style;
  const node = defaults.node;
  const style = sharedStyle === undefined && node?.style === undefined ? undefined : { ...sharedStyle, ...node?.style };
  const result: IRFlowDefaultsNode = {
    ...(node?.shape === undefined ? {} : { shape: node.shape }),
    ...(style === undefined ? {} : { style }),
    ...(node?.layout === undefined ? {} : { layout: node.layout }),
  };

  return Object.keys(result).length === 0 ? undefined : result;
};

const resolveGroupRecord = (source: IRFlowGroup, path: PropertyPath, state: FlowResolveState): CanonicalFlowGroup => {
  const hasThemeOverride = source.theme !== undefined;
  const groupThemeScope = hasThemeOverride ? state.themeScope.withTheme(source.theme!) : state.themeScope;
  const themedDefaults = hasThemeOverride
    ? mergeFlowDefaults(state.inlineDefaults, resolveFlowTheme(groupThemeScope.theme, state.flowThemeDefinitions))
    : state.defaults;
  const groupDefaults = mergeFlowDefaults(themedDefaults, groupDefaultsOverrideOf(source)).group ?? {};
  const { title, description, ...arrangement } = groupDefaults.caption ?? {};
  const sourceCaption = source.caption;
  const caption =
    sourceCaption === undefined
      ? undefined
      : 'title' in sourceCaption
        ? {
            ...arrangement,
            title: { ...title, text: sourceCaption.title.text },
            ...(sourceCaption.description === undefined
              ? {}
              : { description: { ...description, text: sourceCaption.description.text } }),
          }
        : {
            ...arrangement,
            description: { ...description, text: sourceCaption.description.text },
          };

  const { caption: _caption, ...groupSurface } = groupDefaults;
  void _caption;
  const surface = {
    ...mergeProperties([groupSurface], { shouldOverride: value => value !== undefined }),
    ...(source.overflow === undefined ? {} : { overflow: source.overflow }),
  };

  const { rank, layout: sourceLayout, routing, children, ...group } = source;
  const { id } = group;
  const shell: IRLinkGroupShell = {
    ...group,
    namespace: LINK_NAMESPACE,
    type: LINK_GROUP_SHELL_TYPE,
    id,
    ...surface,
    ...(caption === undefined ? {} : { caption }),
    children: [],
  };

  const layout = mergeFlowLayoutIntent(undefined, sourceLayout);
  const resetsNodeDefaults =
    source.defaults?.reset === true ||
    (Array.isArray(source.defaults?.reset) && source.defaults.reset.includes('node'));
  const scopedNodeOverride = source.defaults === undefined ? undefined : scopeNodeDefaultsOverride(source.defaults);
  const nextScopedNodeDefaults = mergeFlowNodeDefaults(
    resetsNodeDefaults ? undefined : state.scopedNodeDefaults,
    scopedNodeOverride,
  );
  const childNodeDefaults = resetsNodeDefaults
    ? scopedNodeOverride
    : hasThemeOverride
      ? mergeFlowNodeDefaults(themedDefaults.node, nextScopedNodeDefaults)
      : mergeFlowNodeDefaults(state.defaults.node, scopedNodeOverride);
  const { node: _previousNodeDefaults, ...restDefaults } = themedDefaults;
  void _previousNodeDefaults;
  const { scopedNodeDefaults: _previousScopedNodeDefaults, ...baseState } = state;
  void _previousScopedNodeDefaults;
  const childState =
    !hasThemeOverride && !resetsNodeDefaults && scopedNodeOverride === undefined
      ? state
      : {
          ...baseState,
          themeScope: groupThemeScope,
          ...(nextScopedNodeDefaults === undefined ? {} : { scopedNodeDefaults: nextScopedNodeDefaults }),
          defaults: {
            ...restDefaults,
            ...(childNodeDefaults === undefined ? {} : { node: childNodeDefaults }),
          },
        };
  const elements = children.map(childId => resolveElementRecord(childId, childState));

  return {
    type: 'group',
    id,
    source,
    shell,
    ...(rank === undefined ? {} : { rank }),
    layout,
    ...(routing === undefined ? {} : { routing }),
    elements,
    path,
  };
};

const resolveElementRecord = (id: string, state: FlowResolveState): CanonicalFlowElement => {
  const node = state.nodes.get(id);
  const path = state.ids.get(id)!;
  if (node !== undefined) return resolveNodeRecord(node, path, state.defaults.node);

  const layoutSource = state.layouts.get(id);
  if (layoutSource !== undefined) {
    const layout: CanonicalFlowLayout = {
      type: 'layout',
      id: layoutSource.id,
      source: layoutSource,
      ...(layoutSource.rank === undefined ? {} : { rank: layoutSource.rank }),
      layout: mergeFlowLayoutIntent(
        undefined,
        layoutSource.kind === 'linear'
          ? {
              direction: layoutSource.direction,
              ...(layoutSource.gap === undefined ? {} : { nodeGap: layoutSource.gap }),
            }
          : {},
      ),
      elements: layoutSource.children.map(childId => resolveElementRecord(childId, state)),
      path,
    };
    return layout;
  }

  return resolveGroupRecord(state.groups.get(id)!, path, state);
};

/** 递归校验穿点样条中间点中引用的节点标识均属于当前 Flow 的节点或分组 */
const assertWaypointReferences = (target: IRTarget | string, path: PropertyPath, state: FlowResolveState): void => {
  if (typeof target === 'string' || (!Array.isArray(target) && 'id' in target)) {
    const id = typeof target === 'string' ? target : target.id;
    if (!state.ids.has(id) || state.layouts.has(id))
      throw new RetikzLinkError({
        code: RetikzLinkErrorCode.FlowReferenceNotFound,
        message: `Smooth waypoint must reference a Node or Group in this Flow: '${id}'.`,
        details: { path, relatedIds: [id] },
      });

    return;
  }

  if (Array.isArray(target)) return;
  if ('between' in target)
    target.between.forEach((point, index) => assertWaypointReferences(point, [...path, 'between', index], state));
  else if ('of' in target) assertWaypointReferences(target.of, [...path, 'of'], state);
  else if ('origin' in target && target.origin !== undefined)
    assertWaypointReferences(target.origin, [...path, 'origin'], state);
};

const resolveEdgeRecord = (authored: IRFlowEdge, index: number, state: FlowResolveState): CanonicalFlowEdge => {
  const resolveEndpoint = (key: 'source' | 'target'): FlowLayoutEndpoint => {
    const value = authored[key];
    const fields = typeof value === 'string' ? { id: value } : value;

    return {
      ...fields,
      overlap: fields.overlap ?? state.defaults.edge?.[key]?.overlap ?? DEFAULT_ENDPOINT_OVERLAP,
    };
  };

  const source = { ...authored, source: resolveEndpoint('source'), target: resolveEndpoint('target') };
  const path: PropertyPath = ['edges', index];
  if (source.routing?.kind === 'smooth')
    source.routing.points.forEach((point, pointIndex) =>
      assertWaypointReferences(point, [...path, 'routing', 'points', pointIndex], state),
    );

  for (const endpoint of ['source', 'target'] as const) {
    const id = source[endpoint].id;
    if (!state.ids.has(id)) {
      throw new RetikzLinkError({
        code: RetikzLinkErrorCode.FlowReferenceNotFound,
        message: `Flow Edge at edges[${index}] ${endpoint} references unknown element '${id}'.`,
        details: { path: [...path, endpoint], relatedIds: [id] },
      });
    }

    if (state.layouts.has(id)) {
      throw new RetikzLinkError({
        code: RetikzLinkErrorCode.FlowEndpointInvalid,
        message: `Flow Edge at edges[${index}] ${endpoint} cannot reference Layout '${id}'.`,
        details: { path: [...path, endpoint], relatedIds: [id], reason: 'layout-endpoint' },
      });
    }
  }

  const merged = mergeFlowEdgeDefaults(state.defaults.edge, {
    ...(authored.direction === undefined ? {} : { direction: authored.direction }),
    ...(authored.style === undefined ? {} : { style: authored.style }),
    ...(authored.sourceMarker === undefined ? {} : { sourceMarker: authored.sourceMarker }),
    ...(authored.targetMarker === undefined ? {} : { targetMarker: authored.targetMarker }),
    ...(authored.labelTextForeground === undefined ? {} : { labelTextForeground: authored.labelTextForeground }),
    ...(authored.labelFont === undefined ? {} : { labelFont: authored.labelFont }),
    ...(authored.labelOpacity === undefined ? {} : { labelOpacity: authored.labelOpacity }),
  });

  return {
    source,
    direction: merged?.direction ?? FlowEdgeDirection.Forward,
    style: merged?.style ?? {},
    ...(merged?.sourceMarker === undefined ? {} : { sourceMarker: merged.sourceMarker }),
    ...(merged?.targetMarker === undefined ? {} : { targetMarker: merged.targetMarker }),
    ...(merged?.labelTextForeground === undefined ? {} : { labelTextForeground: merged.labelTextForeground }),
    ...(merged?.labelFont === undefined ? {} : { labelFont: merged.labelFont }),
    ...(merged?.labelOpacity === undefined ? {} : { labelOpacity: merged.labelOpacity }),
    ...(source.routing === undefined ? {} : { routing: source.routing }),
    path,
  };
};

/** 解析并校验 Flow 流程图输入：检查标识唯一性、包含树无环与完整覆盖、端点合法性，并合并主题与默认配置。`id` 重复、引用缺失、包含非法或端点指向布局容器时抛出 `RetikzLinkError` */
export const resolveFlowDiagram = (source: IRFlowDiagram, context: FlowResolveContext): CanonicalFlowDiagram => {
  const defaults = resolveFlowTheme(context.theme, context.flowThemeDefinitions, source.defaultFlow);
  const themeScope: FlowThemeScope =
    context.withTheme === undefined
      ? createFallbackThemeScope(context.theme)
      : { theme: context.theme, withTheme: context.withTheme };
  const state: FlowResolveState = {
    themeScope,
    flowThemeDefinitions: context.flowThemeDefinitions,
    ...(source.defaultFlow === undefined ? {} : { inlineDefaults: source.defaultFlow }),
    defaults,
    ids: new Map(),
    nodes: new Map(),
    groups: new Map(),
    layouts: new Map(),
    owners: new Map(),
  };
  const groups = source.groups ?? DEFAULT_FLOW_GROUPS;
  const layouts = source.layouts ?? DEFAULT_FLOW_LAYOUTS;
  const rootChildren =
    source.children ?? (groups.length === 0 && layouts.length === 0 ? source.nodes.map(node => node.id) : undefined);
  if (rootChildren === undefined) {
    return containmentFailure(
      'Flow root children is required when groups or layouts are declared.',
      ['children'],
      'children',
      'orphan',
    );
  }
  const catalogs = {
    ...source,
    groups,
    layouts,
    children: rootChildren,
  };
  registerCatalogs(catalogs, state);
  assertCompleteContainment(catalogs, state);
  const elements = rootChildren.map(id => resolveElementRecord(id, state));
  const edges = (source.edges ?? []).map((edge, index) => resolveEdgeRecord(edge, index, state));

  return {
    source,
    defaults,
    layout: mergeFlowLayoutIntent(defaults.layout, source.layout),
    ...(source.routing === undefined ? {} : { routing: source.routing }),
    elements,
    edges,
  };
};
