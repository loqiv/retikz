import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeResolveFlowI18n } from './scope-resolve-flow.i18n';

/** resolveScope 概念流程图的语言 */
export type ScopeResolveFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveScope 四步概念主链、各步外部来源依赖与核心步骤 */
const ScopeResolveFlow: FC<ScopeResolveFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeResolveFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-resolve-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowLayout
          id="col-inherit"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-parent']}
        >
          <FlowNodes
            items={[
              { id: 'src-parent', text: lines(t.srcParent), style: logicFigureNodeStyle.secondary },
              { id: 'inherit', text: lines(t.inherit), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-envelope"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-shape-reg']}
        >
          <FlowNodes
            items={[
              { id: 'src-shape-reg', text: lines(t.srcShapeReg), style: logicFigureNodeStyle.secondary },
              { id: 'envelope', text: lines(t.envelope) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-transforms"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-distance']}
        >
          <FlowNodes
            items={[
              { id: 'src-distance', text: lines(t.srcDistance), style: logicFigureNodeStyle.secondary },
              { id: 'transforms', text: lines(t.transforms), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-clip"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['src-clip-reg']}
        >
          <FlowNodes
            items={[
              { id: 'src-clip-reg', text: lines(t.srcClipReg), style: logicFigureNodeStyle.secondary },
              { id: 'clip-ns', text: lines(t.clipNs) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'src-parent', side: 'bottom' },
            target: { id: 'inherit', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-shape-reg', side: 'bottom' },
            target: { id: 'envelope', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-distance', side: 'bottom' },
            target: { id: 'transforms', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'src-clip-reg', side: 'bottom' },
            target: { id: 'clip-ns', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'inherit', target: 'envelope' },
          { source: 'envelope', target: 'transforms' },
          { source: 'transforms', target: 'clip-ns' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeResolveFlow;
