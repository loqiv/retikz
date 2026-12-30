import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeEvalFlowI18n } from './composite-eval-flow.i18n';

/** 复合组件求值流程图的语言 */
export type CompositeEvalFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示复合组件绑定、回调、可选测量/隔离试算、原子预检与最终提交主链 */
const CompositeEvalFlow: FC<CompositeEvalFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeEvalFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-eval-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'bind', text: lines(t.bind) }]} />

        <FlowLayout
          id="callback-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['probe-group']}
        >
          <FlowNodes items={[{ id: 'callback', text: lines(t.callback), style: logicFigureNodeStyle.important }]} />

          <FlowGroup
            id="probe-group"
            caption={{
              side: 'top',
              title: { text: t.probeGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="probe-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'measure', text: lines(t.measure), style: logicFigureNodeStyle.secondary },
                  { id: 'probe', text: lines(t.probe), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'preflight', text: lines(t.preflight), style: logicFigureNodeStyle.important },
            { id: 'commit', text: lines(t.commit) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'bind', target: 'callback' },
          { source: 'callback', target: 'preflight' },
          { source: 'preflight', target: 'commit' },
          {
            source: { id: 'callback', side: 'bottom' },
            target: { id: 'probe-group', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'probe-group', side: 'right' },
            target: { id: 'preflight', side: 'bottom' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeEvalFlow;
