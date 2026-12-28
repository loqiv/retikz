import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { weaveQueueFlowI18n } from './weave-queue-flow.i18n';

/** Weave 调度与传播流程图的语言 */
export type WeaveQueueFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 WeaveTaskQueue 同步推进、读取点拉起、按粒度止停传播与根分块组装主链 */
const WeaveQueueFlow: FC<WeaveQueueFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = weaveQueueFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="weave-queue-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="flush-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['require']}
        >
          <FlowNodes
            items={[
              { id: 'require', text: lines(t.require), style: logicFigureNodeStyle.secondary },
              { id: 'flush', text: lines(t.flush), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="notify-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['cutoff']}
        >
          <FlowNodes
            items={[
              { id: 'notify', text: lines(t.notify), style: logicFigureNodeStyle.important },
              { id: 'cutoff', text: lines(t.cutoff), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="assemble-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['deferred']}
        >
          <FlowNodes
            items={[
              { id: 'assemble', text: lines(t.assemble) },
              { id: 'deferred', text: lines(t.deferred), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'flush' },
          {
            source: { id: 'flush', side: 'top' },
            target: { id: 'require', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'flush', target: 'notify' },
          {
            source: { id: 'notify', side: 'bottom' },
            target: { id: 'cutoff', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'notify', target: 'assemble' },
          {
            source: { id: 'assemble', side: 'bottom' },
            target: { id: 'deferred', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default WeaveQueueFlow;
