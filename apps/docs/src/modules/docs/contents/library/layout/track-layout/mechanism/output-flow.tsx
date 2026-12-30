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

/** TrackLayout 终测回放与产物投影流程图的语言参数 */
export type OutputFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示双形态槽路径绑定、非空槽终测回放与只读 TrackLayoutArtifact 投影的流程 */
const OutputFlow: FC<OutputFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = outputFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="track-output-flow" direction="right" align="center">
        <FlowLayout
          kind="linear"
          id="bind-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['runtime-inputs']}
        >
          <FlowNodes
            items={[
              { id: 'bind-slots', text: lines(t.bindSlots) },
              { id: 'runtime-inputs', text: lines(t.runtimeInputs), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'final-probe', text: lines(t.finalProbe) }]} />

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

        <FlowNodes items={[{ id: 'project-artifact', text: lines(t.projectArtifact) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'bind-slots', target: 'final-probe' },
          { source: 'final-probe', target: 'align-replay' },
          { source: 'align-replay', target: 'project-artifact' },
          {
            source: { id: 'runtime-inputs', side: 'top' },
            target: { id: 'bind-slots', side: 'bottom' },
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
