import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { cutoffPropagationFlowI18n } from './cutoff-propagation-flow.i18n';

/** 按读取粒度止停传播流程图的语言 */
export type CutoffPropagationFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 notifyConsumers 的三路止停与定向广播判定 */
const CutoffPropagationFlow: FC<CutoffPropagationFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = cutoffPropagationFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="cutoff-propagation-flow" kind="linear" direction="right" gap={32} align="center">
        <FlowNodes items={[{ id: 'producer', text: lines(t.producer), style: logicFigureNodeStyle.important }]} />

        <FlowLayout id="cutoff-rows" kind="linear" direction="down" gap={18} align="start">
          <FlowLayout id="row-ref" kind="linear" direction="right" gap={56} align="center">
            <FlowNodes
              items={[
                { id: 'ref-check', text: lines(t.refCheck), style: logicFigureNodeStyle.important },
                { id: 'ref-stop', text: lines(t.refStop), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>

          <FlowLayout id="row-interior" kind="linear" direction="right" gap={56} align="center">
            <FlowNodes
              items={[
                { id: 'interior-check', text: lines(t.interiorCheck) },
                { id: 'interior-stop', text: lines(t.interiorStop), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>

          <FlowLayout id="row-transform" kind="linear" direction="right" gap={56} align="center">
            <FlowNodes
              items={[
                { id: 'transform-check', text: lines(t.transformCheck) },
                { id: 'transform-target', text: lines(t.transformTarget) },
              ]}
            />
          </FlowLayout>
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'producer', side: 'top' },
            target: { id: 'ref-check', side: 'left' },
            routing: { kind: '|-' },
          },
          { source: 'producer', target: 'interior-check' },
          {
            source: { id: 'producer', side: 'bottom' },
            target: { id: 'transform-check', side: 'left' },
            routing: { kind: '|-' },
          },
          {
            source: 'ref-check',
            target: 'ref-stop',
            label: { text: t.unchanged, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'interior-check',
            target: 'interior-stop',
            label: { text: t.interior, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'transform-check',
            target: 'transform-target',
            label: { text: t.targeted, position: 'midway', side: 'center', interrupt: true },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CutoffPropagationFlow;
