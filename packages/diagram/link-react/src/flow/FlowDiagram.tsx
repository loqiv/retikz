import type { FlowDiagramOptions } from '@retikz/diagram-vanilla/flow';
import { flowDiagramInputEmbedAdapter } from '@retikz/diagram-vanilla/flow';
import type { AssertEqual } from '@retikz/foundation';
import { Layout } from '@retikz/react';
import type { FC } from 'react';
import { useId, useMemo } from 'react';

import type { DiagramEmbeddableComponent, DiagramLayoutHostProps } from '../_diagram';
import { DiagramDisplayName } from '../display-name';
import type { FlowDiagramProps } from './authoring';
import { collectFlowDiagramInput, createFlowDiagramInput } from './authoring';

export type { FlowDiagramProps } from './authoring';

type FlowRuntimeEmbedProps = Readonly<{
  /** React 嵌入节点的实例标识 */
  id: string;
  input: FlowDiagramOptions;
}>;

/** 供 `<FlowDiagram>` 独立渲染模式在内部 `<Layout>` 中挂载的私有嵌入标记 */
const FlowRuntimeEmbed = (() => null) as unknown as DiagramEmbeddableComponent<FlowRuntimeEmbedProps>;

FlowRuntimeEmbed.displayName = DiagramDisplayName.FlowRuntimeEmbed;
FlowRuntimeEmbed.isTier2Embeddable = true;
FlowRuntimeEmbed.inputEmbedAdapter = flowDiagramInputEmbedAdapter;
FlowRuntimeEmbed.createInputEmbedProps = props => (props as FlowRuntimeEmbedProps).input;

const EMPTY_EXTRA: Readonly<Record<string, unknown>> = Object.freeze({});

const FlowDiagramComponent: FC<FlowDiagramProps> = props => {
  const generatedId = useId();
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
    style,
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
    // FlowDiagram 内容与扩展定义属性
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
    presentation,
    frame,
    defaultDiagram,
    defaultFlow,
    graphRules,
    layout,
    routing,
    flowThemeDefinitions,
    flowLayouts,
    defaultFlowLayout,
    diagramThemeDefinitions,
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

  const input = useMemo(() => {
    const contentProps: FlowDiagramProps = {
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
      ...(presentation === undefined ? {} : { presentation }),
      ...(frame === undefined ? {} : { frame }),
      ...(defaultDiagram === undefined ? {} : { defaultDiagram }),
      ...(defaultFlow === undefined ? {} : { defaultFlow }),
      ...(graphRules === undefined ? {} : { graphRules }),
      ...(layout === undefined ? {} : { layout }),
      ...(routing === undefined ? {} : { routing }),
      ...(flowThemeDefinitions === undefined ? {} : { flowThemeDefinitions }),
      ...(flowLayouts === undefined ? {} : { flowLayouts }),
      ...(defaultFlowLayout === undefined ? {} : { defaultFlowLayout }),
      ...(diagramThemeDefinitions === undefined ? {} : { diagramThemeDefinitions }),
      ...(entityRoles === undefined ? {} : { entityRoles }),
      ...(entityKinds === undefined ? {} : { entityKinds }),
      ...(entityPredicates === undefined ? {} : { entityPredicates }),
      ...(relationRoles === undefined ? {} : { relationRoles }),
      ...(relationKinds === undefined ? {} : { relationKinds }),
      ...(relationPredicates === undefined ? {} : { relationPredicates }),
      ...(graphThemeDefinitions === undefined ? {} : { graphThemeDefinitions }),
      ...(children === undefined ? {} : { children }),
    };
    return collectFlowDiagramInput(contentProps, false);
  }, [
    animations,
    boundingShape,
    children,
    clip,
    defaultDiagram,
    defaultFlow,
    defaultFlowLayout,
    defaults,
    diagramThemeDefinitions,
    entityKinds,
    entityPredicates,
    entityRoles,
    extraProps,
    flowLayouts,
    flowThemeDefinitions,
    frame,
    graphRules,
    graphThemeDefinitions,
    id,
    itemKey,
    layout,
    localNamespace,
    meta,
    paintOnly,
    pointerEvents,
    position,
    presentation,
    relationKinds,
    relationPredicates,
    relationRoles,
    routing,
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

  const embedId = input.id ?? generatedId;
  const embedElement = useMemo(() => <FlowRuntimeEmbed id={embedId} input={input} />, [embedId, input]);
  const layoutHostProps = {
    authoring,
    handlers,
    reconciler,
    onDiagnostic,
    width,
    height,
    viewBox,
    className,
    style,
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
    keyof DiagramLayoutHostProps
  > = true;
  void _assertHostExhaustive;

  return (
    <Layout {...layoutHostProps} compile={compile}>
      {embedElement}
    </Layout>
  );
};

/**
 * 流程图根组件，支持独立渲染与嵌入外层 `<Layout>` 两种模式
 * @description 通过声明式子组件组织实体、分组、固定排列容器与根级关系；嵌入外层 `<Layout>` 时，需将 `width`、`renderer` 等宿主属性移至外层 `<Layout>`，否则抛出 `RetikzDiagramReactError`
 */
export const FlowDiagram = FlowDiagramComponent as DiagramEmbeddableComponent<FlowDiagramProps>;

FlowDiagram.displayName = DiagramDisplayName.FlowDiagram;
FlowDiagram.isTier2Embeddable = true;
FlowDiagram.inputEmbedAdapter = flowDiagramInputEmbedAdapter;
FlowDiagram.createInputEmbedProps = createFlowDiagramInput;
