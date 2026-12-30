import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeDispatcherFlowI18n } from './composite-dispatcher-flow.i18n';

/** Composite 生成树分派复用流程图的语言 */
export type CompositeDispatcherFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 createCompositeElementDispatcher 基于 SlotCursor 的块/页级短路与单元素/试算槽复用 */
const CompositeDispatcherFlow: FC<CompositeDispatcherFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeDispatcherFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-dispatcher-flow" kind="linear" direction="right" gap={22} align="center">
        <FlowNodes
          items={[
            { id: 'locator', text: lines(t.locator) },
            { id: 'cursor', text: lines(t.cursor), style: logicFigureNodeStyle.important },
          ]}
        />

        <FlowLayout id="dispatch-targets" kind="linear" direction="down" gap={14} itemWidth="match-largest">
          <FlowGroup
            id="block-group"
            caption={{
              side: 'top',
              title: { text: t.blockGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="block-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'page-block', text: lines(t.pageBlock), style: logicFigureNodeStyle.secondary },
                  { id: 'scope-block', text: lines(t.scopeBlock), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowGroup
            id="fallback-group"
            caption={{
              side: 'top',
              title: { text: t.fallbackGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="fallback-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'leaf', text: lines(t.leaf), style: logicFigureNodeStyle.important },
                  { id: 'probe', text: lines(t.probe) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'locator', target: 'cursor' },
          {
            source: { id: 'cursor', side: 'top' },
            target: { id: 'block-group', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'cursor', side: 'bottom' },
            target: { id: 'fallback-group', side: 'left' },
            routing: { kind: '|-' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeDispatcherFlow;
