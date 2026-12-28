import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { occurrenceEvolutionFlowI18n } from './occurrence-evolution-flow.i18n';

/** 三层 Occurrence 演进流程图的显示语言 */
export type OccurrenceEvolutionFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 CompileOccurrenceLocator → CompileSceneOccurrence → SceneOccurrence 的三层转换链路 */
const OccurrenceEvolutionFlow: FC<OccurrenceEvolutionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = occurrenceEvolutionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="occurrence-evolution-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'locator', text: lines(t.locator), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="capture-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['tracker-in']}
        >
          <FlowNodes items={[{ id: 'capture', text: lines(t.capture) }]} />
          <FlowNodes items={[{ id: 'tracker-in', text: lines(t.trackerIn), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'compile-occ', text: lines(t.compileOcc), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="resolve-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['rev-in']}
        >
          <FlowNodes items={[{ id: 'resolve-topo', text: lines(t.resolveTopo) }]} />
          <FlowNodes items={[{ id: 'rev-in', text: lines(t.revIn), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'scene-occ', text: lines(t.sceneOcc), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'locator', target: 'capture' },
          { source: 'capture', target: 'compile-occ' },
          { source: 'compile-occ', target: 'resolve-topo' },
          { source: 'resolve-topo', target: 'scene-occ' },
          { source: 'tracker-in', target: 'capture', style: logicFigureEdgeStyle.secondary },
          { source: 'rev-in', target: 'resolve-topo', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default OccurrenceEvolutionFlow;
