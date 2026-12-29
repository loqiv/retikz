import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { participationFlowI18n } from './participation-flow.i18n';

/** OverlayLayout 尺寸参与流程图的语言参数 */
export type ParticipationFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 OverlayLayout 中 include 子项参与容器定尺寸、exclude 子项旁路直接进入最终放置的双规则流程 */
const ParticipationFlow: FC<ParticipationFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = participationFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="overlay-participation-flow" direction="right" align="center">
        <FlowNodes items={[{ id: 'measure-all', text: lines(t.measureAll) }]} />

        <FlowLayout
          kind="linear"
          id="sizing-col"
          direction="down"
          gap={20}
          align="center"
          excludeFromBounds={['exclude-bypass']}
        >
          <FlowLayout kind="linear" id="sizing-row" direction="right" align="center">
            <FlowNodes
              items={[
                {
                  id: 'filter-contributions',
                  text: lines(t.filterContributions),
                  style: logicFigureNodeStyle.important,
                },
              ]}
            />

            <FlowLayout
              kind="linear"
              id="container-col"
              direction="down"
              gap={18}
              align="center"
              excludeFromBounds={['size-policy']}
            >
              <FlowNodes
                items={[
                  { id: 'size-policy', text: lines(t.sizePolicy), style: logicFigureNodeStyle.secondary },
                  { id: 'resolve-container', text: lines(t.resolveContainer) },
                ]}
              />
            </FlowLayout>
          </FlowLayout>

          <FlowNodes
            items={[{ id: 'exclude-bypass', text: lines(t.excludeBypass), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'place-all', text: lines(t.placeAll) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'measure-all', target: 'filter-contributions' },
          { source: 'filter-contributions', target: 'resolve-container' },
          { source: 'resolve-container', target: 'place-all' },
          {
            source: { id: 'size-policy', side: 'bottom' },
            target: { id: 'resolve-container', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'measure-all', side: 'bottom' },
            target: { id: 'exclude-bypass', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'exclude-bypass', side: 'right' },
            target: { id: 'place-all', side: 'bottom' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ParticipationFlow;
