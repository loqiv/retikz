import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodeResolveFlowI18n } from './node-resolve-flow.i18n';

/** resolveNode 概念流程图的语言 */
export type NodeResolveFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveNode 五步概念主链、各步外部来源依赖与三个 Node 专属重点步骤 */
const NodeResolveFlow: FC<NodeResolveFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodeResolveFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="node-resolve-flow" kind="linear" direction="right" gap={16} align="center">
        <FlowLayout
          id="col-style"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-theme']}
        >
          <FlowNodes
            items={[
              { id: 'src-theme', text: lines(t.srcTheme), style: logicFigureNodeStyle.secondary },
              { id: 'style', text: lines(t.styleColor), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-expand"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-defaults']}
        >
          <FlowNodes
            items={[
              { id: 'src-defaults', text: lines(t.srcDefaults), style: logicFigureNodeStyle.secondary },
              { id: 'expand', text: lines(t.expandCheck) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-bind"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-registries']}
        >
          <FlowNodes
            items={[
              { id: 'src-registries', text: lines(t.srcRegistries), style: logicFigureNodeStyle.secondary },
              { id: 'bind', text: lines(t.bindCapability), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-content"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-resources']}
        >
          <FlowNodes
            items={[
              { id: 'src-resources', text: lines(t.srcResources), style: logicFigureNodeStyle.secondary },
              { id: 'content', text: lines(t.paintContent) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'scale', text: lines(t.scaleFinalize), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'src-theme', side: 'bottom' },
            target: { id: 'style', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-defaults', side: 'bottom' },
            target: { id: 'expand', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-registries', side: 'bottom' },
            target: { id: 'bind', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-resources', side: 'bottom' },
            target: { id: 'content', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'style', target: 'expand' },
          { source: 'expand', target: 'bind' },
          { source: 'bind', target: 'content' },
          { source: 'content', target: 'scale' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NodeResolveFlow;
