import type { BranchDiagramOptions } from '@retikz/diagram-vanilla/branch';
import { branchDiagramInputEmbedAdapter } from '@retikz/diagram-vanilla/branch';
import type { AssertEqual } from '@retikz/foundation';
import { Layout } from '@retikz/react';
import type { FC } from 'react';
import { useId, useMemo } from 'react';

import type { DiagramEmbeddableComponent, DiagramLayoutHostProps } from '../_diagram';
import { DiagramDisplayName } from '../display-name';
import type { BranchDiagramProps } from './authoring';
import { collectBranchDiagramInput, createBranchDiagramInput } from './authoring';

export type { BranchDiagramProps } from './authoring';

type BranchRuntimeEmbedProps = Readonly<{
  /** React 嵌入节点的实例标识 */
  id: string;
  input: BranchDiagramOptions;
}>;

/** 供 `<BranchDiagram>` 独立渲染模式在内部 `<Layout>` 中挂载的私有嵌入标记 */
const BranchRuntimeEmbed = (() => null) as unknown as DiagramEmbeddableComponent<BranchRuntimeEmbedProps>;

BranchRuntimeEmbed.displayName = DiagramDisplayName.BranchRuntimeEmbed;
BranchRuntimeEmbed.isTier2Embeddable = true;
BranchRuntimeEmbed.inputEmbedAdapter = branchDiagramInputEmbedAdapter;
BranchRuntimeEmbed.createInputEmbedProps = props => (props as BranchRuntimeEmbedProps).input;

const EMPTY_EXTRA: Readonly<Record<string, unknown>> = Object.freeze({});

const BranchDiagramComponent: FC<BranchDiagramProps> = props => {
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
    // BranchDiagram 内容与扩展定义属性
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
    mainBranch,
    layout,
    presentation,
    frame,
    defaultDiagram,
    branchLayouts,
    defaultBranchLayout,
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
    const contentProps: BranchDiagramProps = {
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
      ...(mainBranch === undefined ? {} : { mainBranch }),
      ...(layout === undefined ? {} : { layout }),
      ...(presentation === undefined ? {} : { presentation }),
      ...(frame === undefined ? {} : { frame }),
      ...(defaultDiagram === undefined ? {} : { defaultDiagram }),
      ...(branchLayouts === undefined ? {} : { branchLayouts }),
      ...(defaultBranchLayout === undefined ? {} : { defaultBranchLayout }),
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
    return collectBranchDiagramInput(contentProps, false);
  }, [
    animations,
    boundingShape,
    branchLayouts,
    children,
    clip,
    defaultBranchLayout,
    defaultDiagram,
    defaults,
    diagramThemeDefinitions,
    entityKinds,
    entityPredicates,
    entityRoles,
    extraProps,
    frame,
    graphThemeDefinitions,
    id,
    itemKey,
    layout,
    localNamespace,
    mainBranch,
    meta,
    paintOnly,
    pointerEvents,
    position,
    presentation,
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

  const embedId = input.id ?? generatedId;
  const embedElement = useMemo(() => <BranchRuntimeEmbed id={embedId} input={input} />, [embedId, input]);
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
 * 分支图根组件，支持独立渲染与嵌入外层 `<Layout>` 两种模式
 * @description 通过平级 `<BranchNode>` 与 `<Branch>` 子节点声明共享节点和分支路径；嵌入外层 `<Layout>` 时，需将 `width`、`renderer` 等宿主属性移至外层 `<Layout>`，否则抛出 `RetikzDiagramReactError`
 */
export const BranchDiagram = BranchDiagramComponent as DiagramEmbeddableComponent<BranchDiagramProps>;

BranchDiagram.displayName = DiagramDisplayName.BranchDiagram;
BranchDiagram.isTier2Embeddable = true;
BranchDiagram.inputEmbedAdapter = branchDiagramInputEmbedAdapter;
BranchDiagram.createInputEmbedProps = createBranchDiagramInput;
