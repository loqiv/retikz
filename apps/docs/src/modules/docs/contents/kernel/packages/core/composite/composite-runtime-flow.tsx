import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeRuntimeFlowI18n } from './composite-runtime-flow.i18n';

/** Composite 运行时输入绑定与派生作用域流程图的语言 */
export type CompositeRuntimeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Composite 的运行时输入分离绑定、三种子图转交方式与 withScope 试算派生 */
const CompositeRuntimeFlow: FC<CompositeRuntimeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeRuntimeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-runtime-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes
          items={[
            { id: 'entry', text: lines(t.entry) },
            { id: 'attach', text: lines(t.attach) },
            { id: 'read', text: lines(t.read), style: logicFigureNodeStyle.important },
          ]}
        />

        <FlowLayout
          id="forward-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['derived-scope']}
        >
          <FlowGroup
            id="forward-group"
            caption={{
              side: 'top',
              title: { text: t.forwardGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="forward-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'select', text: lines(t.select) },
                  { id: 'transfer', text: lines(t.transfer), style: logicFigureNodeStyle.important },
                  { id: 'bind', text: lines(t.bind) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes
            items={[{ id: 'derived-scope', text: lines(t.derivedScope), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'attach' },
          { source: 'attach', target: 'read' },
          { source: 'read', target: 'forward-group' },
          {
            source: { id: 'derived-scope', side: 'top' },
            target: { id: 'forward-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'forward-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeRuntimeFlow;
