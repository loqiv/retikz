import type { AssertEqual } from '@retikz/foundation';
import type { GraphDefinitionOptions } from '@retikz/graph';
import type { GraphOptions, InputGraph } from '@retikz/graph-vanilla';
import { graphInputEmbedAdapter } from '@retikz/graph-vanilla';
import type { ReactInputEmbedContext, ReactItemKeyProps } from '@retikz/react';
import { Layout, mapReactItemKey } from '@retikz/react';
import type { FC, ReactNode } from 'react';
import { useId, useMemo } from 'react';

import { GraphDisplayName } from '../display-name';
import type { GraphEmbeddableComponent } from '../embeddable-component';
import { RetikzGraphReactError, RetikzGraphReactErrorCode } from '../errors';
import { useGraphThemeDefinitions } from '../theme-context';
import type { GraphLayoutHostProps } from './authoring';
import { collectGraphChildren, graphLayoutHostPropKeys } from './authoring';

export type { GraphLayoutHostProps } from './authoring';

/** `<Graph>` 组件属性，支持独立渲染时的 `<Layout>` 宿主属性与自定义 Graph 扩展定义 */
export type GraphProps = Omit<InputGraph, 'children' | 'key'> &
  ReactItemKeyProps &
  GraphDefinitionOptions &
  GraphLayoutHostProps &
  Readonly<{
    /** Graph 作用域内按声明顺序排列的 Core 或 Tier 2 子元素 */
    children?: ReactNode;
  }>;

/** 将 `<Graph>` 的 JSX 属性与子节点组装为 Vanilla `GraphOptions`，嵌入模式下禁止传入独立宿主属性 */
const collectGraphInput = (props: GraphProps, embedId: string, rejectHostProps: boolean): GraphOptions => {
  const unsupported = rejectHostProps ? graphLayoutHostPropKeys.filter(key => Object.hasOwn(props, key)) : [];
  if (rejectHostProps && unsupported.length > 0) {
    throw new RetikzGraphReactError({
      code: RetikzGraphReactErrorCode.GraphHostPropsInvalid,
      message: `embedded Graph does not support standalone Layout props: ${unsupported.join(', ')}; move them to the outer <Layout>`,
      details: { label: 'Graph', reason: 'standalone-host-props-in-embedded-mode' },
    });
  }

  const { children, authoring: _authoring, ...input } = mapReactItemKey(props);
  void _authoring;
  for (const key of graphLayoutHostPropKeys) Reflect.deleteProperty(input, key);

  const collected = collectGraphChildren(children, embedId);

  return {
    ...input,
    ...(collected.length === 0 ? {} : { children: collected }),
  };
};

/** 将嵌入在 `<Layout>` 内的 `<Graph>` 属性转换为 Vanilla 嵌入配置 */
const createGraphInput = (props: Readonly<Record<string, unknown>>, context: ReactInputEmbedContext) =>
  collectGraphInput(props, context.id, true);

type GraphRuntimeEmbedProps = Readonly<{
  input: GraphOptions;
}>;

/** 供 `<Graph>` 独立渲染模式在内部 `<Layout>` 中挂载的私有嵌入标记 */
const GraphRuntimeEmbed = (() => null) as unknown as GraphEmbeddableComponent<GraphRuntimeEmbedProps>;

GraphRuntimeEmbed.displayName = GraphDisplayName.GraphRuntimeEmbed;
GraphRuntimeEmbed.isTier2Embeddable = true;
GraphRuntimeEmbed.inputEmbedAdapter = graphInputEmbedAdapter;
GraphRuntimeEmbed.createInputEmbedProps = props => {
  const { input } = props as GraphRuntimeEmbedProps;
  return input;
};

const EMPTY_EXTRA: Readonly<Record<string, unknown>> = Object.freeze({});

const GraphComponent: FC<GraphProps> = props => {
  const generatedId = useId();
  const ambientGraphThemeDefinitions = useGraphThemeDefinitions();
  const {
    // 宿主 Layout 属性
    authoring,
    handlers,
    reconciler,
    onDiagnostic,
    width,
    height,
    viewBox,
    className,
    renderer,
    animate,
    snapshotAt,
    animationRef,
    idPrefix,
    onArtifacts,
    onCompileResult,
    // 编译选项
    nodeDistance,
    fontSize,
    lowerTex,
    shapes,
    boundaries,
    clips,
    arrows,
    patterns,
    paths,
    composites,
    themeDefinitions,
    // Graph 内容与扩展定义属性
    itemKey,
    theme,
    id,
    localNamespace,
    transforms,
    position,
    zIndex,
    clip,
    boundingShape,
    meta,
    animations,
    defaults,
    paintOnly,
    pointerEvents,
    defaultGraph,
    graphRules,
    entityRoles,
    entityKinds,
    entityPredicates,
    relationRoles,
    relationKinds,
    relationPredicates,
    graphThemeDefinitions,
    children,
    ...rest
  } = props;

  const extraProps = Object.keys(rest).length === 0 ? EMPTY_EXTRA : rest;

  const collected = useMemo(() => {
    const contentProps: GraphProps = {
      ...(extraProps === EMPTY_EXTRA ? {} : extraProps),
      ...(itemKey === undefined ? {} : { itemKey }),
      ...(theme === undefined ? {} : { theme }),
      ...(id === undefined ? {} : { id }),
      ...(localNamespace === undefined ? {} : { localNamespace }),
      ...(transforms === undefined ? {} : { transforms }),
      ...(position === undefined ? {} : { position }),
      ...(zIndex === undefined ? {} : { zIndex }),
      ...(clip === undefined ? {} : { clip }),
      ...(boundingShape === undefined ? {} : { boundingShape }),
      ...(meta === undefined ? {} : { meta }),
      ...(animations === undefined ? {} : { animations }),
      ...(defaults === undefined ? {} : { defaults }),
      ...(paintOnly === undefined ? {} : { paintOnly }),
      ...(pointerEvents === undefined ? {} : { pointerEvents }),
      ...(defaultGraph === undefined ? {} : { defaultGraph }),
      ...(graphRules === undefined ? {} : { graphRules }),
      ...(entityRoles === undefined ? {} : { entityRoles }),
      ...(entityKinds === undefined ? {} : { entityKinds }),
      ...(entityPredicates === undefined ? {} : { entityPredicates }),
      ...(relationRoles === undefined ? {} : { relationRoles }),
      ...(relationKinds === undefined ? {} : { relationKinds }),
      ...(relationPredicates === undefined ? {} : { relationPredicates }),
      ...(graphThemeDefinitions === undefined ? {} : { graphThemeDefinitions }),
      ...(children === undefined ? {} : { children }),
    };
    const input = collectGraphInput(contentProps, id ?? generatedId, false);
    if (ambientGraphThemeDefinitions === undefined || ambientGraphThemeDefinitions.length === 0) return input;

    return {
      ...input,
      graphThemeDefinitions:
        input.graphThemeDefinitions === undefined
          ? ambientGraphThemeDefinitions
          : [...ambientGraphThemeDefinitions, ...input.graphThemeDefinitions],
    };
  }, [
    ambientGraphThemeDefinitions,
    animations,
    boundingShape,
    children,
    clip,
    defaultGraph,
    defaults,
    entityKinds,
    entityPredicates,
    entityRoles,
    extraProps,
    generatedId,
    graphRules,
    graphThemeDefinitions,
    id,
    itemKey,
    localNamespace,
    meta,
    paintOnly,
    pointerEvents,
    position,
    relationKinds,
    relationPredicates,
    relationRoles,
    theme,
    transforms,
    zIndex,
  ]);

  const compile = useMemo(() => {
    if (
      nodeDistance === undefined &&
      fontSize === undefined &&
      lowerTex === undefined &&
      shapes === undefined &&
      boundaries === undefined &&
      clips === undefined &&
      arrows === undefined &&
      patterns === undefined &&
      paths === undefined &&
      composites === undefined &&
      themeDefinitions === undefined
    ) {
      return undefined;
    }

    return {
      nodeDistance,
      fontSize,
      lowerTex,
      shapes,
      boundaries,
      clips,
      arrows,
      patterns,
      paths,
      composites,
      themeDefinitions,
    };
  }, [
    arrows,
    boundaries,
    clips,
    composites,
    fontSize,
    lowerTex,
    nodeDistance,
    paths,
    patterns,
    shapes,
    themeDefinitions,
  ]);

  const embedElement = useMemo(() => <GraphRuntimeEmbed input={collected} />, [collected]);
  const layoutHostProps = {
    authoring,
    handlers,
    reconciler,
    onDiagnostic,
    width,
    height,
    viewBox,
    className,
    renderer,
    animate,
    snapshotAt,
    animationRef,
    idPrefix,
    onArtifacts,
    onCompileResult,
  };
  const _assertHostExhaustive: AssertEqual<
    keyof typeof layoutHostProps | keyof NonNullable<typeof compile>,
    keyof GraphLayoutHostProps
  > = true;
  void _assertHostExhaustive;

  return (
    <Layout {...layoutHostProps} compile={compile}>
      {embedElement}
    </Layout>
  );
};

/**
 * Graph 根组件，支持独立渲染与嵌入外层 `<Layout>` 两种模式
 * @description 独立使用时自动创建 `<Layout>` 并合并 `<GraphThemeProvider>` 注入的主题定义；作为 `<Layout>` 子节点嵌入时，需将 `width`、`renderer` 等宿主属性移至外层 `<Layout>`，否则抛出 `RetikzGraphReactError`
 */
export const Graph = GraphComponent as GraphEmbeddableComponent<GraphProps>;

Graph.displayName = GraphDisplayName.Graph;
Graph.isTier2Embeddable = true;
Graph.inputEmbedAdapter = graphInputEmbedAdapter;
Graph.createInputEmbedProps = createGraphInput;
