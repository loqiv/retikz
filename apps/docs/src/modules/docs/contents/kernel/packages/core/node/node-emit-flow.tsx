import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodeEmitFlowI18n } from './node-emit-flow.i18n';

/** emitNode 绘制与组装流程图的语言 */
export type NodeEmitFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 emitNode 的三路按需绘制、外观解耦、条件分组包装与双通道边界输出 */
const NodeEmitFlow: FC<NodeEmitFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodeEmitFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="node-emit-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="emit-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-emit-all']}
        >
          <FlowNodes
            items={[{ id: 'hit-emit-all', text: lines(t.hitEmitAll), style: logicFigureNodeStyle.secondary }]}
          />
          <FlowLayout id="emit-row" kind="linear" direction="right" gap={18} align="center">
            <FlowLayout
              id="lanes-col"
              kind="linear"
              direction="down"
              gap={14}
              align="center"
              excludeFromBounds={['decouple']}
            >
              <FlowGroup
                id="lanes-group"
                caption={{
                  side: 'top',
                  title: { text: t.lanesGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
                }}
                border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
                padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
                cornerRadius={6}
              >
                <FlowLayout id="lanes-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                  <FlowNodes
                    items={[
                      { id: 'e-frame', text: lines(t.eFrame) },
                      { id: 'e-content', text: lines(t.eContent), style: logicFigureNodeStyle.important },
                      { id: 'e-labels', text: lines(t.eLabels) },
                    ]}
                  />
                </FlowLayout>
              </FlowGroup>
              <FlowNodes items={[{ id: 'decouple', text: lines(t.decouple), style: logicFigureNodeStyle.secondary }]} />
            </FlowLayout>

            <FlowGroup
              id="out-group"
              caption={{
                side: 'top',
                title: { text: t.outGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
              }}
              border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
              padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
              cornerRadius={6}
            >
              <FlowLayout id="out-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                <FlowNodes
                  items={[
                    { id: 'grouping', text: lines(t.grouping), style: logicFigureNodeStyle.important },
                    { id: 'bounds', text: lines(t.bounds) },
                  ]}
                />
              </FlowLayout>
            </FlowGroup>
          </FlowLayout>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-emit-all', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'lanes-group' },
          {
            source: { id: 'decouple', side: 'top' },
            target: { id: 'lanes-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'lanes-group', target: 'out-group' },
          { source: 'out-group', target: 'output' },
          {
            source: { id: 'hit-emit-all', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NodeEmitFlow;
