import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodeMeasureFeedbackI18n } from './node-measure-feedback.i18n';

/** measureNodeBody 耦合求解与有界反馈流程图的语言 */
export type NodeMeasureFeedbackProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 measureNodeBody 的 prepared.frame 短路、首次前向求值、32 轮反馈与定界校验 */
const NodeMeasureFeedback: FC<NodeMeasureFeedbackProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodeMeasureFeedbackI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="measure-feedback" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="middle-paths"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['fast-frame']}
        >
          <FlowNodes items={[{ id: 'fast-frame', text: lines(t.fastFrame), style: logicFigureNodeStyle.secondary }]} />
          <FlowLayout id="solve-row" kind="linear" direction="right" gap={16} align="center">
            <FlowLayout
              id="forward-col"
              kind="linear"
              direction="down"
              gap={14}
              align="center"
              excludeFromBounds={['guard']}
            >
              <FlowNodes
                items={[
                  { id: 'forward', text: lines(t.forward) },
                  { id: 'guard', text: lines(t.guard), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>
            <FlowGroup
              id="solver-group"
              caption={{
                side: 'top',
                title: { text: t.solverGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
              }}
              border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
              padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
              cornerRadius={6}
            >
              <FlowLayout id="solver-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                <FlowNodes
                  items={[
                    { id: 'no-reflow', text: lines(t.noReflow), style: logicFigureNodeStyle.secondary },
                    { id: 'solver-overflow', text: lines(t.solverOverflow), style: logicFigureNodeStyle.important },
                    { id: 'solver-ratio', text: lines(t.solverRatio), style: logicFigureNodeStyle.important },
                  ]}
                />
              </FlowLayout>
            </FlowGroup>
            <FlowNodes items={[{ id: 'clamp', text: lines(t.clamp) }]} />
          </FlowLayout>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'fast-frame', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'forward' },
          {
            source: { id: 'guard', side: 'top' },
            target: { id: 'forward', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'forward', target: 'solver-group' },
          { source: 'solver-group', target: 'clamp' },
          {
            source: { id: 'fast-frame', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'clamp', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NodeMeasureFeedback;
