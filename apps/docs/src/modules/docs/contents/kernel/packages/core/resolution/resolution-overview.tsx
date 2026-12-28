import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { resolutionOverviewI18n } from './resolution-overview.i18n';

/** 声明解析主链图的语言 */
export type ResolutionOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0] },
  { text: pair[1], font: { size: 12 }, fill: 'gray' as const },
];

/** 展示 IRXxx 与解析上下文汇入 resolve 产出 CanonicalXxx 的主链 */
const ResolutionOverview: FC<ResolutionOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = resolutionOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout
        id="resolution-overview"
        kind="grid"
        gap={{ row: 24, column: 24 }}
        placements={[
          ['source', 'merge', 'expand', 'canonical'],
          [null, 'context', null, null],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'source', text: lines(t.source) },
            { id: 'merge', text: lines(t.merge), style: logicFigureNodeStyle.important },
            { id: 'expand', text: lines(t.expand), style: logicFigureNodeStyle.important },
            { id: 'canonical', text: lines(t.canonical) },
            { id: 'context', text: lines(t.context), style: logicFigureNodeStyle.secondary },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'source', target: 'merge' },
          { source: 'merge', target: 'expand' },
          { source: 'expand', target: 'canonical' },
          { source: 'context', target: 'merge', style: logicFigureEdgeStyle.secondary },
          { source: 'context', target: 'expand', routing: { kind: '-|' }, style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ResolutionOverview;
