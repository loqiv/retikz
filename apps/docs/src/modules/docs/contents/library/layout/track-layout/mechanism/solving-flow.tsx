import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { solvingFlowI18n } from './solving-flow.i18n';

/** TrackLayout 单向求解链流程图的语言参数 */
export type SolvingFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 TrackLayout 初测非空槽、折流分组与冻结水平轨宽、受约束重测纵轴高度的单向求解链 */
const SolvingFlow: FC<SolvingFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = solvingFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="track-solving-flow" direction="right" align="center">
        <FlowNodes items={[{ id: 'probe-slots', text: lines(t.probeSlots) }]} />

        <FlowLayout
          kind="linear"
          id="freeze-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['direction-branch']}
        >
          <FlowNodes
            items={[
              { id: 'freeze-x', text: lines(t.freezeX), style: logicFigureNodeStyle.important },
              { id: 'direction-branch', text: lines(t.directionBranch), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'remeasure-y', text: lines(t.remeasureY) }]} />

        <FlowLayout
          kind="linear"
          id="commit-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['no-regroup']}
        >
          <FlowNodes
            items={[
              { id: 'commit-layout', text: lines(t.commitLayout) },
              { id: 'no-regroup', text: lines(t.noRegroup), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'probe-slots', target: 'freeze-x' },
          { source: 'freeze-x', target: 'remeasure-y' },
          { source: 'remeasure-y', target: 'commit-layout' },
          {
            source: { id: 'direction-branch', side: 'top' },
            target: { id: 'freeze-x', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'no-regroup', side: 'top' },
            target: { id: 'commit-layout', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SolvingFlow;
