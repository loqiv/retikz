import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeReferenceEnvelopeI18n } from './scope-reference-envelope.i18n';

/** 整体引用流程的语言 */
export type ScopeReferenceEnvelopeProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示子树布局汇总为包络后核对父 frame 占位身份，未覆盖时回填占位、已覆盖时保留后定义子节点 */
const ScopeReferenceEnvelope: FC<ScopeReferenceEnvelopeProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeReferenceEnvelopeI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="reference-paths" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'layouts', text: lines(t.nodes.layouts) },
            { id: 'envelope', text: lines(t.nodes.envelope) },
          ]}
        />

        <FlowLayout
          id="check-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['placeholder']}
        >
          <FlowNodes
            items={[
              { id: 'check', text: lines(t.nodes.check) },
              { id: 'placeholder', text: lines(t.nodes.placeholder), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="outcome-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['preserve']}
        >
          <FlowNodes
            items={[
              { id: 'resolved', text: lines(t.nodes.resolved), style: logicFigureNodeStyle.important },
              { id: 'preserve', text: lines(t.nodes.preserve), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'layouts', target: 'envelope' },
          { source: 'envelope', target: 'check' },
          { source: 'placeholder', target: 'check', style: logicFigureEdgeStyle.secondary },
          { source: 'check', target: 'resolved', label: t.edges.unchanged },
          {
            source: 'check',
            target: 'preserve',
            routing: { kind: '|-' },
            label: { text: t.edges.replaced, position: 0.72 },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeReferenceEnvelope;
