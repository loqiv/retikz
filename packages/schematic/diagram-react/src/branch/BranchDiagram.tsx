import type { BranchDiagramOptions } from '@retikz/diagram-vanilla/branch';
import { branchDiagramInputEmbedAdapter } from '@retikz/diagram-vanilla/branch';
import { Layout } from '@retikz/react';
import type { FC } from 'react';
import { useId, useMemo } from 'react';

import type { DiagramEmbeddableComponent } from '../_diagram/authoring';
import { diagramLayoutHostPropsOf } from '../_diagram/authoring';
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

const BranchDiagramComponent: FC<BranchDiagramProps> = props => {
  const generatedId = useId();
  const input = useMemo(() => collectBranchDiagramInput(props, false), [props]);
  const {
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
    ...hostProps
  } = diagramLayoutHostPropsOf(props);

  return (
    <Layout
      {...hostProps}
      compile={{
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
      }}
    >
      <BranchRuntimeEmbed id={input.id ?? generatedId} input={input} />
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
