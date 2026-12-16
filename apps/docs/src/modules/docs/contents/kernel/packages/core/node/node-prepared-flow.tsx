import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodePreparedFlowI18n } from './node-prepared-flow.i18n';

/** Node Prepared 缓存命中路径流程图的语言 */
export type NodePreparedFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示 compileNode 中 layout/emit 的整体 overall 短路与全部局部切片命中路径 */
const NodePreparedFlow: FC<NodePreparedFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodePreparedFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="node-prepared-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="layout-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-layout-all']}
        >
          <FlowNodes
            items={[{ id: 'hit-layout-all', text: lines(t.hitLayoutAll), style: logicFigureNodeStyle.secondary }]}
          />
          <FlowGroup
            id="layout-group"
            caption={{
              side: 'top',
              title: { text: t.layoutGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="layout-hits" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'hit-body', text: lines(t.hitBody), style: logicFigureNodeStyle.important },
                  { id: 'hit-labels-l', text: lines(t.hitLabelsL) },
                  { id: 'hit-place', text: lines(t.hitPlace) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>

        <FlowNodes
          items={[{ id: 'layout-overall', text: lines(t.layoutOverall), style: logicFigureNodeStyle.important }]}
        />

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
          <FlowGroup
            id="emit-group"
            caption={{
              side: 'top',
              title: { text: t.emitGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="emit-hits" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'hit-e-frame', text: lines(t.hitEFrame) },
                  { id: 'hit-e-content', text: lines(t.hitEContent), style: logicFigureNodeStyle.important },
                  { id: 'hit-e-labels', text: lines(t.hitELabels) },
                  { id: 'hit-e-out', text: lines(t.hitEOut), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-layout-all', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'layout-group' },
          { source: 'hit-body', target: 'hit-labels-l' },
          { source: 'hit-labels-l', target: 'hit-place' },
          {
            source: { id: 'hit-layout-all', side: 'right' },
            target: { id: 'layout-overall', anchor: { side: 'top', fraction: 0.35 } },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'layout-group', target: 'layout-overall' },
          {
            source: { id: 'layout-overall', anchor: { side: 'top', fraction: 0.65 } },
            target: { id: 'hit-emit-all', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'layout-overall', target: 'emit-group' },
          {
            source: { id: 'hit-emit-all', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'emit-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NodePreparedFlow;
