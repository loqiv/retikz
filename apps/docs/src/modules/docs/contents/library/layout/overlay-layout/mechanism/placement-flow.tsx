import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { placementFlowI18n } from './placement-flow.i18n';

/** OverlayLayout 槽位与回放流程图的语言参数 */
export type PlacementFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 OverlayLayout 从选择参照模式、求解槽位、对齐偏移到回放与容器裁切的流程 */
const PlacementFlow: FC<PlacementFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = placementFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="overlay-placement-flow" direction="right" align="center">
        <FlowNodes items={[{ id: 'choose-mode', text: lines(t.chooseMode) }]} />

        <FlowLayout
          kind="linear"
          id="slot-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['placement-mode']}
        >
          <FlowNodes
            items={[
              { id: 'resolve-slot', text: lines(t.resolveSlot), style: logicFigureNodeStyle.important },
              { id: 'placement-mode', text: lines(t.placementMode), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'align-offset', text: lines(t.alignOffset) }]} />

        <FlowLayout
          kind="linear"
          id="replay-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['overflow-policy']}
        >
          <FlowNodes
            items={[
              { id: 'replay-clip', text: lines(t.replayClip) },
              { id: 'overflow-policy', text: lines(t.overflowPolicy), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'choose-mode', target: 'resolve-slot' },
          { source: 'resolve-slot', target: 'align-offset' },
          { source: 'align-offset', target: 'replay-clip' },
          {
            source: { id: 'placement-mode', side: 'top' },
            target: { id: 'resolve-slot', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'overflow-policy', side: 'top' },
            target: { id: 'replay-clip', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PlacementFlow;
