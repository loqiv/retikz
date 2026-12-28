import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeMemoFlowI18n } from './composite-memo-flow.i18n';

/** memo 跨轮继承流程图的显示语言 */
export type CompositeMemoFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示复合组件 memo 跨轮继承资格校验、只读传入、候选暂存与提交后晋升的流程 */
const CompositeMemoFlow: FC<CompositeMemoFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeMemoFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-memo-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowLayout
          id="memo-check-col"
          kind="linear"
          direction="down"
          gap={28}
          align="center"
          excludeFromBounds={['reset']}
        >
          <FlowNodes items={[{ id: 'check', text: lines(t.check), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'reset', text: lines(t.reset), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'pass', text: lines(t.pass) },
            { id: 'stage', text: lines(t.stage) },
            { id: 'promote', text: lines(t.promote), style: logicFigureNodeStyle.important },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'check', target: 'pass' },
          { source: 'pass', target: 'stage' },
          { source: 'stage', target: 'promote' },
          {
            source: 'check',
            target: 'reset',
            label: { text: t.resetLabel, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeMemoFlow;
