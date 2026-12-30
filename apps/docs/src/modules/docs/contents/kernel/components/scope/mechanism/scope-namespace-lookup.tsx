import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeNamespaceLookupI18n } from './scope-namespace-lookup.i18n';

/** 名称查找与注册流程的语言 */
export type ScopeNamespaceLookupProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 区分由内向外首次命中即止的查找链路与仅写当前 frame 的注册链路 */
const ScopeNamespaceLookup: FC<ScopeNamespaceLookupProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeNamespaceLookupI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="namespace-operations" kind="linear" direction="right" align="start">
        <FlowGroup id="lookup" caption={{ title: { text: t.stages[0] }, side: 'top' }}>
          <FlowLayout
            id="lookup-paths"
            kind="grid"
            placements={[
              ['current', 'outer', 'absent'],
              ['hit', null, null],
            ]}
            itemWidth="match-largest"
          >
            <FlowNodes
              items={[
                { id: 'current', text: lines(t.nodes.current) },
                { id: 'outer', text: lines(t.nodes.outer) },
                { id: 'absent', text: lines(t.nodes.absent), style: logicFigureNodeStyle.secondary },
                { id: 'hit', text: lines(t.nodes.hit), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowGroup id="registration" caption={{ title: { text: t.stages[1] }, side: 'top' }}>
          <FlowLayout id="registration-actions" kind="linear" direction="down" gap={22} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'register', text: lines(t.nodes.register) },
                { id: 'replace', text: lines(t.nodes.replace), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'current', target: 'hit', label: t.edges.hit },
          { source: 'current', target: 'outer', label: t.edges.miss },
          {
            source: 'outer',
            target: 'hit',
            routing: { kind: '|-' },
            label: { text: t.edges.hit, position: 0.72 },
          },
          { source: 'outer', target: 'absent', label: t.edges.allMiss, style: logicFigureEdgeStyle.secondary },
          { source: 'register', target: 'replace', label: t.edges.exists, style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeNamespaceLookup;
