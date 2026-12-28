import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { gradientPrecedenceFlowI18n } from './gradient-precedence-flow.i18n';

/** 渐变比例尺优先级决策图的语言参数 */
export type GradientPrecedenceFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 sequential 与 diverging 渐变比例尺在 range、scheme 与 defaultRange 间的决策优先级 */
const GradientPrecedenceFlow: FC<GradientPrecedenceFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = gradientPrecedenceFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="gradient-precedence-flow" kind="linear" direction="down" gap={24} align="center">
        <FlowNodes items={[{ id: 'domain', style: logicFigureNodeStyle.importantData, text: lines(t.domain) }]} />

        <FlowLayout id="row-tiers" kind="linear" direction="right" gap={16} align="center">
          <FlowNodes
            items={[
              { id: 'p-range', style: logicFigureNodeStyle.important, text: lines(t.pRange) },
              { id: 'p-scheme', style: logicFigureNodeStyle.important, text: lines(t.pScheme) },
              { id: 'p-default', style: logicFigureNodeStyle.secondary, text: lines(t.pDefault) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'eval', style: logicFigureNodeStyle.importantData, text: lines(t.eval) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'domain', side: 'bottom', overlap: 'separate' },
            target: { id: 'p-range', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'domain', side: 'bottom', overlap: 'separate' },
            target: { id: 'p-scheme', side: 'top' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'domain', side: 'bottom', overlap: 'separate' },
            target: { id: 'p-default', side: 'top' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'p-range', side: 'bottom' },
            target: { id: 'eval', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'p-scheme', side: 'bottom' },
            target: { id: 'eval', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'p-default', side: 'bottom' },
            target: { id: 'eval', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default GradientPrecedenceFlow;
