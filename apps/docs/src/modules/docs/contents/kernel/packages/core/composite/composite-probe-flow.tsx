import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeProbeFlowI18n } from './composite-probe-flow.i18n';

/** Composite 隔离试算与重放流程图的语言 */
export type CompositeProbeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Composite 的 tryMeasureChild/tryLayoutChild 隔离试算、resolvePathTargets 查询与 placeChild/createScope 落地 */
const CompositeProbeFlow: FC<CompositeProbeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeProbeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-probe-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="probe-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['fail-raise']}
        >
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
                  { id: 'measure', text: lines(t.measure) },
                  { id: 'layout', text: lines(t.layout), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'fail-raise', text: lines(t.failRaise), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowLayout
          id="probed-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['query-targets']}
        >
          <FlowNodes
            items={[
              { id: 'query-targets', text: lines(t.queryTargets), style: logicFigureNodeStyle.secondary },
              {
                id: 'probed',
                text: lines(t.probed),
                layout: { margin: { left: 10, right: 10 } },
                style: logicFigureNodeStyle.important,
              },
            ]}
          />
        </FlowLayout>

        <FlowGroup
          id="commit-group"
          caption={{
            side: 'top',
            title: { text: t.commitGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="commit-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'replay', text: lines(t.replay), style: logicFigureNodeStyle.important },
                { id: 'create-scope', text: lines(t.createScope) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'probe-group' },
          {
            source: { id: 'fail-raise', side: 'top' },
            target: { id: 'probe-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'probe-group', target: 'probed' },
          {
            source: { id: 'probed', side: 'top' },
            target: { id: 'query-targets', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'probed', target: 'commit-group' },
          { source: 'commit-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeProbeFlow;
