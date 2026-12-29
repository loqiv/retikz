import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeEnvelopeFlowI18n } from './scope-envelope-flow.i18n';

/** Scope 继承复用与增量矩形包络流程图的显示语言 */
export type ScopeEnvelopeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveWeaveScope 继承复用与 updateWeaveScopeEnvelope 的 O(k) 快路径及全量回退 */
const ScopeEnvelopeFlow: FC<ScopeEnvelopeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeEnvelopeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-envelope-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes
          items={[
            { id: 'resolve', text: lines(t.resolve) },
            { id: 'check', text: lines(t.check) },
          ]}
        />

        <FlowLayout id="envelope-paths" kind="linear" direction="down" gap={32} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'fast', text: lines(t.fast), style: logicFigureNodeStyle.important },
              { id: 'fallback', text: lines(t.fallback), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'compile', text: lines(t.compile) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'resolve', target: 'check' },
          { source: { id: 'check', side: 'top' }, target: { id: 'fast', side: 'left' }, routing: { kind: '|-' } },
          {
            source: { id: 'check', side: 'bottom' },
            target: { id: 'fallback', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: { id: 'fast', side: 'right' }, target: { id: 'compile', side: 'top' }, routing: { kind: '-|' } },
          {
            source: { id: 'fallback', side: 'right' },
            target: { id: 'compile', side: 'bottom' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeEnvelopeFlow;
