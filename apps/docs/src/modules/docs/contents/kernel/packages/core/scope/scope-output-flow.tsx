import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeOutputFlowI18n } from './scope-output-flow.i18n';

/** Scope 双通道边界投影流程图的语言 */
export type ScopeOutputFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 projectScopeOutputBounds 区分装饰裁剪与逻辑布局占位的双通道投影 */
const ScopeOutputFlow: FC<ScopeOutputFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeOutputFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-output-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="channels-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['group-props']}
        >
          <FlowGroup
            id="channels-group"
            caption={{
              side: 'top',
              title: { text: t.channelsGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="channels-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'deco', text: lines(t.deco), style: logicFigureNodeStyle.important },
                  { id: 'layout', text: lines(t.layout) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes
            items={[{ id: 'group-props', text: lines(t.groupProps), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'channels-group' },
          {
            source: { id: 'group-props', side: 'top' },
            target: { id: 'channels-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'channels-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeOutputFlow;
