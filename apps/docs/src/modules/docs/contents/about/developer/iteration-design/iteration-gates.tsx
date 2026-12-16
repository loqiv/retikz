import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { iterationGatesI18n } from './iteration-gates.i18n';

export type IterationGatesFigureProps = Readonly<{ lang?: Lang }>;

export const IterationGatesFigure: FC<IterationGatesFigureProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = iterationGatesI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} layout={{ direction: 'down', nodeGap: 20 }}>
      <FlowLayout kind="linear" id="iteration" direction="down" align="center" gap={48}>
        <FlowLayout kind="linear" id="design" direction="right" align="center" gap={28}>
          <FlowNodes
            items={[
              { id: 'adr', text: i18n.adr },
              { id: 'architecture-gate', text: i18n.architectureGate, style: logicFigureNodeStyle.important },
              { id: 'confirm-adr', text: i18n.confirmAdr },
            ]}
          />
        </FlowLayout>
        <FlowLayout kind="linear" id="planning" direction="right" align="center" gap={28}>
          <FlowNodes
            items={[
              { id: 'plan', text: i18n.plan },
              { id: 'plan-gate', text: i18n.planGate, style: logicFigureNodeStyle.important },
              { id: 'implementation', text: i18n.implementation },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'adr', target: 'architecture-gate' },
          { source: 'architecture-gate', target: 'confirm-adr' },
          { source: 'confirm-adr', target: 'plan', routing: { kind: 'orthogonal' } },
          { source: 'plan', target: 'plan-gate' },
          { source: 'plan-gate', target: 'implementation' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default IterationGatesFigure;
