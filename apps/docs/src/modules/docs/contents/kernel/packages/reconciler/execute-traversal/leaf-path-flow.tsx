import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { leafPathFlowI18n } from './leaf-path-flow.i18n';

/** Path 叶子组装流程图的显示语言 */
export type LeafPathFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Path 占位入队、退帧前切只读阶段访问 runtime 求值（含字面量快路径）与原位回填的完整流程 */
const LeafPathFlow: FC<LeafPathFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = leafPathFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="leaf-path-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowLayout
          id="path-queue-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['queue-io']}
        >
          <FlowNodes items={[{ id: 'queue', text: lines(t.queue), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'queue-io', text: lines(t.queueIo), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowLayout
          id="path-eval-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['eval-rt']}
        >
          <FlowGroup
            id="eval-group"
            caption={{
              side: 'top',
              title: { text: t.evalGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="eval-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'phase', text: lines(t.phase) },
                  { id: 'compile', text: lines(t.compile), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'eval-rt', text: lines(t.evalRt), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'backfill', text: lines(t.backfill), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'queue', target: 'eval-group' },
          { source: 'phase', target: 'compile' },
          { source: 'eval-group', target: 'backfill' },
          { source: 'queue-io', target: 'queue', style: logicFigureEdgeStyle.secondary },
          { source: 'eval-rt', target: 'eval-group', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LeafPathFlow;
