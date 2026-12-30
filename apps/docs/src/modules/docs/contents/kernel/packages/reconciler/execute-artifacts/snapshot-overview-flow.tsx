import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { snapshotOverviewFlowI18n } from './snapshot-overview-flow.i18n';

/** 编译快照汇集与下游消费流程图的显示语言 */
export type SnapshotOverviewFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示子树输出、工作区资源与追踪器经 finalizeSceneCompilation 汇总为 SceneCompilationSnapshot 并供下游消费的链路 */
const SnapshotOverviewFlow: FC<SnapshotOverviewFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = snapshotOverviewFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="snapshot-overview-flow" kind="linear" direction="right" gap={24} align="center">
        <FlowLayout
          id="subtree-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['artifacts-in']}
        >
          <FlowNodes items={[{ id: 'subtree', text: lines(t.subtree) }]} />
          <FlowNodes
            items={[{ id: 'artifacts-in', text: lines(t.artifactsIn), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowLayout
          id="finalize-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['ws-in']}
        >
          <FlowNodes items={[{ id: 'finalize', text: lines(t.finalize), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'ws-in', text: lines(t.wsIn), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'snapshot', text: lines(t.snapshot), style: logicFigureNodeStyle.important }]} />

        <FlowGroup
          id="consumer-group"
          caption={{
            side: 'top',
            title: { text: t.consumerGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="consumer-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'render', text: lines(t.render) },
                { id: 'host', text: lines(t.host) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'subtree', target: 'finalize' },
          { source: 'finalize', target: 'snapshot' },
          { source: 'snapshot', target: 'consumer-group' },
          { source: 'artifacts-in', target: 'subtree', style: logicFigureEdgeStyle.secondary },
          { source: 'ws-in', target: 'finalize', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SnapshotOverviewFlow;
