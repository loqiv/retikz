import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { schedulingConceptFlowI18n } from './scheduling-concept-flow.i18n';

/** 拓扑关系与依赖调度概念流程图的语言 */
export type SchedulingConceptFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 用白话概念展示拓扑依赖图如何驱动按需拉起、按读取内容止停与局部重装 */
const SchedulingConceptFlow: FC<SchedulingConceptFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = schedulingConceptFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scheduling-concept-flow" kind="linear" direction="right" gap={26} align="center">
        <FlowNodes
          items={[
            { id: 'edit', text: lines(t.edit) },
            { id: 'graph', text: lines(t.graph), style: logicFigureNodeStyle.important },
            { id: 'pull', text: lines(t.pull) },
          ]}
        />

        <FlowLayout id="verify-col" kind="linear" direction="down" gap={24} align="center" excludeFromBounds={['stop']}>
          <FlowNodes
            items={[
              { id: 'verify', text: lines(t.verify), style: logicFigureNodeStyle.important },
              { id: 'stop', text: lines(t.stop), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'update', text: lines(t.update) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'edit', target: 'graph' },
          { source: 'graph', target: 'pull' },
          { source: 'pull', target: 'verify' },
          {
            source: { id: 'verify', side: 'bottom' },
            target: { id: 'stop', side: 'top' },
            label: { text: t.unchanged, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'verify',
            target: 'update',
            label: { text: t.changed, position: 'midway', side: 'center', interrupt: true },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SchedulingConceptFlow;
