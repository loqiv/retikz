import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopePlacementFlowI18n } from './scope-placement-flow.i18n';

/** Scope 两段放置流程图的语言 */
export type ScopePlacementFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Scope 跨子树两段放置的四步执行顺序、锚点 pivot 延后与 placement 缓存短路 */
const ScopePlacementFlow: FC<ScopePlacementFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopePlacementFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-placement-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowLayout
          id="prep-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['pivot-note']}
        >
          <FlowNodes
            items={[
              { id: 'prep', text: lines(t.prep), style: logicFigureNodeStyle.important },
              { id: 'pivot-note', text: lines(t.pivotNote), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'subtree', text: lines(t.subtree) },
            { id: 'envelope', text: lines(t.envelope) },
          ]}
        />

        <FlowLayout
          id="place-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-place']}
        >
          <FlowNodes
            items={[
              { id: 'hit-place', text: lines(t.hitPlace), style: logicFigureNodeStyle.secondary },
              { id: 'place', text: lines(t.place), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'pivot-note', side: 'top' },
            target: { id: 'prep', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'prep', target: 'subtree' },
          { source: 'subtree', target: 'envelope' },
          {
            source: { id: 'envelope', side: 'top' },
            target: { id: 'hit-place', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'envelope', target: 'place' },
          {
            source: { id: 'hit-place', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'place', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopePlacementFlow;
