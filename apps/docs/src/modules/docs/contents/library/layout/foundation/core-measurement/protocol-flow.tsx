import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { protocolFlowI18n } from './protocol-flow.i18n';

/** Core 测量与布局协议流程图的语言参数 */
export type ProtocolFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Core 在 contribution 与 layout 两种求值模式下如何协调测量、隔离试算与选中重放 */
const ProtocolFlow: FC<ProtocolFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = protocolFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="core-protocol-flow" kind="linear" direction="right" align="center" gap={32}>
        <FlowNodes
          items={[
            { id: 'proposal', text: lines(t.proposal) },
            { id: 'mode', text: lines(t.mode), style: logicFigureNodeStyle.important },
          ]}
        />

        <FlowLayout id="protocol-branches" kind="linear" direction="down" gap={26} align="start">
          <FlowLayout id="contrib-branch" kind="linear" direction="right" align="center" gap={24}>
            <FlowNodes
              items={[
                { id: 'measure', text: lines(t.measure) },
                { id: 'contrib-out', text: lines(t.contribOut), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>

          <FlowLayout id="layout-branch" kind="linear" direction="right" align="center" gap={24}>
            <FlowLayout
              id="probe-col"
              kind="linear"
              direction="down"
              gap={16}
              align="center"
              excludeFromBounds={['unused']}
            >
              <FlowNodes
                items={[
                  { id: 'probe', text: lines(t.probe) },
                  { id: 'unused', text: lines(t.unused), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>

            <FlowNodes items={[{ id: 'replay', text: lines(t.replay), style: logicFigureNodeStyle.important }]} />
          </FlowLayout>
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'proposal', target: 'mode' },
          { source: 'mode', target: 'measure', label: t.edgeContrib },
          { source: 'measure', target: 'contrib-out' },
          { source: 'mode', target: 'probe', label: t.edgeLayout },
          { source: 'probe', target: 'unused', style: logicFigureEdgeStyle.secondary },
          { source: 'probe', target: 'replay' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ProtocolFlow;
