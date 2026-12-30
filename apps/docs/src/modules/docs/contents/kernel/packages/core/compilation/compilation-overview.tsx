import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compilationOverviewI18n } from './compilation-overview.i18n';

/** Core 原子阶段模型图的语言 */
export type CompilationOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Core 单实体的 resolve → canon → compile(prepared?) → compiled 契约及调用方边界 */
const CompilationOverview: FC<CompilationOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = compilationOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout
        id="compilation-overview"
        kind="grid"
        gap={{ row: 24, column: 20 }}
        placements={[
          ['ir', 'resolve', 'canon', 'compile', 'compiled'],
          [null, null, 'caller', null, null],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'ir', text: lines(t.ir) },
            { id: 'resolve', text: lines(t.resolve), style: logicFigureNodeStyle.important },
            { id: 'canon', text: lines(t.canon) },
            { id: 'compile', text: lines(t.compile), style: logicFigureNodeStyle.important },
            { id: 'compiled', text: lines(t.compiled) },
            { id: 'caller', text: lines(t.caller), style: logicFigureNodeStyle.secondary },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'resolve' },
          { source: 'resolve', target: 'canon' },
          { source: 'canon', target: 'compile' },
          { source: 'compile', target: 'compiled' },
          { source: 'caller', target: 'resolve', routing: { kind: '-|' }, style: logicFigureEdgeStyle.secondary },
          { source: 'caller', target: 'compile', routing: { kind: '-|' }, style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompilationOverview;
