import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { legendPipelineI18n } from './legend-pipeline.i18n';

export type LegendPipelineProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** Legend 测量、排布与并列输出的流程 */
const LegendPipeline: FC<LegendPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const labels = legendPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="pipeline" kind="linear" direction="right" align="center" gap={32}>
        <FlowLayout id="main-stages" kind="linear" direction="right" align="center" gap={24}>
          <FlowNodes
            items={[
              { id: 'ir', text: lines(labels[0]) },
              { id: 'definition', text: lines(labels[1]) },
              { id: 'resolve', text: lines(labels[2]) },
              { id: 'replay', text: lines(labels[3]), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="outputs" kind="linear" direction="down" gap={14} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'core-ir', text: lines(labels[4]) },
              { id: 'artifact', text: lines(labels[5]), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'definition' },
          { source: 'definition', target: 'resolve' },
          { source: 'resolve', target: 'replay' },
          {
            source: { id: 'replay', side: 'right', overlap: 'separate' },
            target: { id: 'core-ir', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'replay', side: 'right', overlap: 'separate' },
            target: { id: 'artifact', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LegendPipeline;
