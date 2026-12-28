import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { autoRegressionFlowI18n } from './auto-regression-flow.i18n';

/** auto 回归候选筛选与择优流程图的语言参数 */
export type AutoRegressionFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 auto 回归从候选展开、异常剔除到原始空间 Kahan MSE 择优的完整链路 */
const AutoRegressionFlow: FC<AutoRegressionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = autoRegressionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="auto-regression-flow" kind="linear" direction="down" gap={24} align="center">
        <FlowLayout id="prep-spine" kind="linear" direction="down" gap={20} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'expand', text: lines(t.expand) },
              { id: 'bind', style: logicFigureNodeStyle.important, text: lines(t.bind) },
              { id: 'fit', style: logicFigureNodeStyle.important, text: lines(t.fit) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="row-outcome" kind="linear" direction="right" gap={22} align="center">
          <FlowNodes
            items={[
              { id: 'skip', style: logicFigureNodeStyle.error, text: lines(t.skip) },
              { id: 'score', style: logicFigureNodeStyle.important, text: lines(t.score) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'pick', style: logicFigureNodeStyle.importantData, text: lines(t.pick) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: { id: 'expand', side: 'bottom' }, target: { id: 'bind', side: 'top' } },
          { source: { id: 'bind', side: 'bottom' }, target: { id: 'fit', side: 'top' } },
          {
            source: { id: 'fit', side: 'bottom', overlap: 'separate' },
            target: { id: 'skip', side: 'top' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'fit', side: 'bottom', overlap: 'separate' },
            target: { id: 'score', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'skip', side: 'bottom' },
            target: { id: 'pick', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'score', side: 'bottom' },
            target: { id: 'pick', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default AutoRegressionFlow;
