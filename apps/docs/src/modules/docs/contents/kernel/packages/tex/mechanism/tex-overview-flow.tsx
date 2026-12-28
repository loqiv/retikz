import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { texOverviewFlowI18n } from './tex-overview-flow.i18n';

export type TexOverviewFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

const contractBadgeStyle = {
  stroke: 'lightgray',
  strokeWidth: 1,
} as const;

/** 展示 @retikz/core 与 @retikz/tex 沿 TexLowerer 契约协作的同步主链 */
const TexOverviewFlow: FC<TexOverviewFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = texOverviewFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="tex-overview-root" kind="linear" direction="down" gap={24} align="center">
        <FlowGroup
          id="core-domain"
          caption={{
            side: 'top',
            title: { text: t.coreGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 10, right: 14, bottom: 12, left: 14 }}
          cornerRadius={6}
        >
          <FlowLayout id="core-row" kind="linear" direction="right" gap={28} align="center">
            <FlowNodes
              items={[
                { id: 'core-parse', text: lines(t.parse) },
                { id: 'core-segment', text: lines(t.segment) },
                { id: 'core-emit', text: lines(t.emit) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout id="contract-row" kind="linear" direction="right" gap={96} align="center">
          <FlowNodes
            items={[
              {
                id: 'contract-call',
                style: { ...logicFigureNodeStyle.secondary, ...contractBadgeStyle },
                text: [{ text: t.edgeCall, font: { size: 12 } }],
              },
              {
                id: 'contract-return',
                style: { ...logicFigureNodeStyle.secondary, ...contractBadgeStyle },
                text: [{ text: t.edgeReturn, font: { size: 12 } }],
              },
            ]}
          />
        </FlowLayout>

        <FlowGroup
          id="tex-domain"
          caption={{
            side: 'bottom',
            title: { text: t.texGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 12, right: 14, bottom: 10, left: 14 }}
          cornerRadius={6}
        >
          <FlowLayout id="tex-row" kind="linear" direction="right" gap={28} align="center">
            <FlowNodes
              items={[
                { id: 'tex-lower', text: lines(t.lower), style: logicFigureNodeStyle.important },
                { id: 'tex-engine', text: lines(t.engine) },
                { id: 'tex-svg', text: lines(t.svgLower), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'core-parse', target: 'core-segment' },
          {
            source: { id: 'core-segment', side: 'bottom' },
            target: { id: 'contract-call', side: 'top' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'contract-call', side: 'bottom' },
            target: { id: 'tex-lower', side: 'top' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'tex-lower', target: 'tex-engine' },
          { source: 'tex-engine', target: 'tex-svg' },
          {
            source: { id: 'tex-svg', anchor: 'top' },
            target: { id: 'contract-return', anchor: 'bottom' },
          },
          {
            source: { id: 'contract-return', anchor: 'top' },
            target: { id: 'core-emit', anchor: 'bottom' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TexOverviewFlow;
