import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import { BuiltinRelationRole } from '@retikz/graph';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  LogicFigureEntityKind,
  LogicFigureRelationKind,
  logicFigureGraphProps,
  logicFigureRelationKinds,
} from '@/modules/docs/components/logic-figure';

import { solvingFlowI18n } from './solving-flow.i18n';

/** TrackLayout 单向求解链流程图的语言参数 */
export type SolvingFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示 TrackLayout 初测非空槽、折流分组与冻结水平轨宽、受约束重测纵轴高度的单向求解链 */
const SolvingFlow: FC<SolvingFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = solvingFlowI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout kind="linear" id="track-solving-flow" direction="right" align="center">
        <FlowEntities items={[{ id: 'probe-slots', role: 'activity', text: lines(t.probeSlots) }]} />

        <FlowLayout
          kind="linear"
          id="freeze-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['direction-branch']}
        >
          <FlowEntities
            items={[
              {
                id: 'freeze-x',
                role: 'activity',
                kind: LogicFigureEntityKind.Important,
                text: lines(t.freezeX),
              },
              {
                id: 'direction-branch',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.directionBranch),
              },
            ]}
          />
        </FlowLayout>

        <FlowEntities items={[{ id: 'remeasure-y', role: 'activity', text: lines(t.remeasureY) }]} />

        <FlowLayout
          kind="linear"
          id="commit-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['no-regroup']}
        >
          <FlowEntities
            items={[
              { id: 'commit-layout', role: 'activity', text: lines(t.commitLayout) },
              {
                id: 'no-regroup',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.noRegroup),
              },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowRelations
        items={[
          { source: 'probe-slots', target: 'freeze-x' },
          { source: 'freeze-x', target: 'remeasure-y' },
          { source: 'remeasure-y', target: 'commit-layout' },
          {
            source: { id: 'direction-branch', side: 'top' },
            target: { id: 'freeze-x', side: 'bottom' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
          {
            source: { id: 'no-regroup', side: 'top' },
            target: { id: 'commit-layout', side: 'bottom' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SolvingFlow;
