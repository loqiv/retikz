import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { measurementFlowI18n } from './measurement-flow.i18n';

/** 测量与冻结流程图的语言参数 */
export type MeasurementFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 FlexLayout 单向冻结主轴槽位后再进行精确重测与交叉轴放置的流程 */
const MeasurementFlow: FC<MeasurementFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = measurementFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="measurement-flow" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'probe', text: lines(t.probe) }]} />

        <FlowLayout
          id="freeze-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['flex-rules']}
        >
          <FlowNodes
            items={[
              { id: 'freeze', text: lines(t.freeze), style: logicFigureNodeStyle.important },
              { id: 'flex-rules', text: lines(t.flexRules), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'exact', text: lines(t.exact) }]} />

        <FlowLayout
          id="place-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['cross-metrics']}
        >
          <FlowNodes
            items={[
              { id: 'place', text: lines(t.place) },
              { id: 'cross-metrics', text: lines(t.crossMetrics), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'probe', target: 'freeze' },
          { source: 'flex-rules', target: 'freeze', style: logicFigureEdgeStyle.secondary },
          { source: 'freeze', target: 'exact' },
          { source: 'exact', target: 'place' },
          { source: 'cross-metrics', target: 'place', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default MeasurementFlow;
