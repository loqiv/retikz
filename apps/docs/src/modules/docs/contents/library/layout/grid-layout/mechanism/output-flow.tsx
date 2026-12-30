import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { outputFlowI18n } from './output-flow.i18n';

/** GridLayout 最终输出流程图的语言参数 */
export type OutputFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示冻结轨道后仅回放选中候选、隔离试测并发布 Scene 与 Artifact 的流程 */
const OutputFlow: FC<OutputFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = outputFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="grid-output-flow" direction="right" align="center">
        <FlowNodes items={[{ id: 'frozen-tracks', text: lines(t.frozenTracks) }]} />

        <FlowLayout
          kind="linear"
          id="final-probe-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['discarded-probes']}
        >
          <FlowNodes
            items={[
              { id: 'final-probe', text: lines(t.finalProbe) },
              { id: 'discarded-probes', text: lines(t.discardedProbes), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          kind="linear"
          id="replay-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['placement-rules']}
        >
          <FlowNodes
            items={[
              { id: 'align-replay', text: lines(t.alignReplay), style: logicFigureNodeStyle.important },
              { id: 'placement-rules', text: lines(t.placementRules), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'publish', text: lines(t.publish) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'frozen-tracks', target: 'final-probe' },
          { source: 'final-probe', target: 'align-replay' },
          { source: 'align-replay', target: 'publish' },
          {
            source: { id: 'final-probe', side: 'bottom' },
            target: { id: 'discarded-probes', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'placement-rules', side: 'top' },
            target: { id: 'align-replay', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default OutputFlow;
