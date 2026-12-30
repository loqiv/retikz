import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeContextFlowI18n } from './composite-context-flow.i18n';

/** Composite 子树上下文传播与读取核验流程图的语言 */
export type CompositeContextFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Composite 子树上下文的建键、择支提供、链式传播、最近读取与缓存核验闭环 */
const CompositeContextFlow: FC<CompositeContextFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeContextFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-context-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'key', text: lines(t.key) }]} />

        <FlowLayout
          id="provide-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['lineage']}
        >
          <FlowNodes
            items={[
              { id: 'provide', text: lines(t.provide), style: logicFigureNodeStyle.important },
              { id: 'lineage', text: lines(t.lineage), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowGroup
          id="branch-group"
          caption={{
            side: 'top',
            title: { text: t.branchGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="branch-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'enter', text: lines(t.enter), style: logicFigureNodeStyle.important },
                { id: 'passthrough', text: lines(t.passthrough) },
                { id: 'isolated', text: lines(t.isolated), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout id="read-col" kind="linear" direction="down" gap={14} align="center" excludeFromBounds={['cache']}>
          <FlowNodes
            items={[
              { id: 'read', text: lines(t.read), style: logicFigureNodeStyle.important },
              { id: 'cache', text: lines(t.cache), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'key', target: 'provide' },
          {
            source: { id: 'lineage', side: 'top' },
            target: { id: 'provide', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'provide', target: 'branch-group' },
          { source: 'branch-group', target: 'read' },
          {
            source: { id: 'read', side: 'bottom' },
            target: { id: 'cache', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeContextFlow;
