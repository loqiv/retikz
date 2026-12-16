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

import { outputFlowI18n } from './output-flow.i18n';

/** TrackLayout 终测回放与产物投影流程图的语言参数 */
export type OutputFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示双形态槽路径绑定、非空槽终测回放与只读 TrackLayoutArtifact 投影的流程 */
const OutputFlow: FC<OutputFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = outputFlowI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout kind="linear" id="track-output-flow" direction="right" align="center">
        <FlowLayout
          kind="linear"
          id="bind-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['runtime-inputs']}
        >
          <FlowEntities
            items={[
              { id: 'bind-slots', role: 'activity', text: lines(t.bindSlots) },
              {
                id: 'runtime-inputs',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.runtimeInputs),
              },
            ]}
          />
        </FlowLayout>

        <FlowEntities items={[{ id: 'final-probe', role: 'activity', text: lines(t.finalProbe) }]} />

        <FlowLayout
          kind="linear"
          id="replay-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['placement-rules']}
        >
          <FlowEntities
            items={[
              {
                id: 'align-replay',
                role: 'activity',
                kind: LogicFigureEntityKind.Important,
                text: lines(t.alignReplay),
              },
              {
                id: 'placement-rules',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.placementRules),
              },
            ]}
          />
        </FlowLayout>

        <FlowEntities items={[{ id: 'project-artifact', role: 'activity', text: lines(t.projectArtifact) }]} />
      </FlowLayout>
      <FlowRelations
        items={[
          { source: 'bind-slots', target: 'final-probe' },
          { source: 'final-probe', target: 'align-replay' },
          { source: 'align-replay', target: 'project-artifact' },
          {
            source: { id: 'runtime-inputs', side: 'top' },
            target: { id: 'bind-slots', side: 'bottom' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
          {
            source: { id: 'placement-rules', side: 'top' },
            target: { id: 'align-replay', side: 'bottom' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default OutputFlow;
