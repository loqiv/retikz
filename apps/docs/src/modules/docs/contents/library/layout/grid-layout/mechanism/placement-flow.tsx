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

/** GridLayout 占位流程图的语言参数 */
export type PlacementFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 GridLayout 从显式占位、自动搜索到补齐隐式轨道与生成连续槽位的流程 */
const PlacementFlow: FC<PlacementFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = placementFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="grid-placement-flow" direction="right" align="center">
        <FlowLayout
          kind="linear"
          id="explicit-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['explicit-config']}
        >
          <FlowNodes
            items={[
              { id: 'explicit', text: lines(t.explicit) },
              { id: 'explicit-config', text: lines(t.explicitConfig), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          kind="linear"
          id="auto-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['auto-config']}
        >
          <FlowNodes
            items={[
              { id: 'auto', text: lines(t.auto) },
              { id: 'auto-config', text: lines(t.autoConfig), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          kind="linear"
          id="implicit-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['implicit-config']}
        >
          <FlowNodes
            items={[
              { id: 'materialize', text: lines(t.materialize), style: logicFigureNodeStyle.important },
              { id: 'implicit-config', text: lines(t.implicitConfig), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'slots', text: lines(t.slots) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'explicit', target: 'auto' },
          { source: 'auto', target: 'materialize' },
          { source: 'materialize', target: 'slots' },
          {
            source: { id: 'explicit-config', side: 'top' },
            target: { id: 'explicit', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'auto-config', side: 'top' },
            target: { id: 'auto', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'implicit-config', side: 'top' },
            target: { id: 'materialize', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PlacementFlow;
