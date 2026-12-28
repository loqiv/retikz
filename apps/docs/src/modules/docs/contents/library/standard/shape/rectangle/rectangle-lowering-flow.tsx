import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { rectangleLoweringFlowI18n } from './rectangle-lowering-flow.i18n';

export type RectangleLoweringFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** Rectangle 四种输入形式收敛到 rectangle Step 与闭合 Path 的流程 */
const RectangleLoweringFlow: FC<RectangleLoweringFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = rectangleLoweringFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="rectangle-flow" kind="linear" direction="right" align="center" gap={32}>
        <FlowLayout id="input-branches" kind="linear" direction="down" align="end" gap={16}>
          <FlowNodes items={[{ id: 'direct-form', text: lines(t.directForm) }]} />
          <FlowLayout id="computed-branch" kind="linear" direction="right" align="center" gap={20}>
            <FlowNodes
              items={[
                { id: 'computed-form', text: lines(t.computedForm) },
                { id: 'corner-calculation', text: lines(t.cornerCalc) },
              ]}
            />
          </FlowLayout>
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'rectangle-step', text: lines(t.rectStep), style: logicFigureNodeStyle.important },
            { id: 'closed-path', text: lines(t.closedPath) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          {
            source: { id: 'direct-form', side: 'right' },
            target: { id: 'rectangle-step', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          { source: 'computed-form', target: 'corner-calculation' },
          {
            source: { id: 'corner-calculation', side: 'right' },
            target: { id: 'rectangle-step', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          { source: 'rectangle-step', target: 'closed-path' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default RectangleLoweringFlow;
