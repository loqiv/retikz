import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEndpoint,
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodeLabelFlowI18n } from './node-label-flow.i18n';

/** Node label 布局流程图的语言 */
export type NodeLabelFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示节点附属标签的两级切片复用、零旋转轴对齐采样与相对偏移输出 */
const NodeLabelFlow: FC<NodeLabelFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodeLabelFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="node-label-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="measure-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-meas']}
        >
          <FlowNodes
            items={[
              { id: 'hit-meas', text: lines(t.hitMeas), style: logicFigureNodeStyle.secondary },
              { id: 'measure', text: lines(t.measure) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'measured', text: lines(t.measured), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="place-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-place', 'aa-guard']}
        >
          <FlowNodes items={[{ id: 'hit-place', text: lines(t.hitPlace), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="place-group"
            caption={{
              side: 'top',
              title: { text: t.placeGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="place-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'border', text: lines(t.border), style: logicFigureNodeStyle.important },
                  { id: 'box', text: lines(t.box) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'aa-guard', text: lines(t.aaGuard), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-meas', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'measure' },
          {
            source: { id: 'hit-meas', side: 'right' },
            target: logicFigureEndpoint('measured', 'top', 0.35),
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'measure', target: 'measured' },
          {
            source: logicFigureEndpoint('measured', 'top', 0.65),
            target: { id: 'hit-place', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'measured', target: 'place-group' },
          { source: 'border', target: 'box' },
          {
            source: { id: 'aa-guard', side: 'top' },
            target: { id: 'place-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-place', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'place-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default NodeLabelFlow;
