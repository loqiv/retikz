import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { sessionLifecycleFlowI18n } from './session-lifecycle-flow.i18n';

/** SceneReconciler 会话五态状态机流程图的语言 */
export type SessionLifecycleFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Idle、Preparing、Committing 主循环与 Broken、Disposed 终态流转 */
const SessionLifecycleFlow: FC<SessionLifecycleFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = sessionLifecycleFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="session-lifecycle-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowNodes items={[{ id: 'idle', text: lines(t.idle), style: logicFigureNodeStyle.important }]} />

        <FlowLayout id="mid-col" kind="linear" direction="down" gap={18} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'preparing', text: lines(t.preparing) },
              { id: 'committing', text: lines(t.committing), style: logicFigureNodeStyle.important },
              { id: 'disposed', text: lines(t.disposed), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'broken', text: lines(t.broken), style: logicFigureNodeStyle.secondary }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: { id: 'idle', side: 'top' }, target: { id: 'preparing', side: 'left' }, routing: { kind: '|-' } },
          { source: 'preparing', target: 'committing' },
          { source: 'committing', target: 'idle' },
          { source: 'committing', target: 'broken', style: logicFigureEdgeStyle.secondary },
          {
            source: { id: 'idle', side: 'bottom' },
            target: { id: 'disposed', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'broken', side: 'bottom' },
            target: { id: 'disposed', side: 'right' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SessionLifecycleFlow;
