import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { providerOverviewI18n } from './provider-overview.i18n';

/** Provider 依赖图解析流程的语言 */
export type ProviderOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 resolveCoreProviderDependencies 的五步线性流水线 */
const ProviderOverview: FC<ProviderOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = providerOverviewI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'down' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout
        id="provider-overview"
        kind="grid"
        gap={{ row: 28, column: 24 }}
        placements={[
          ['contrib', 'index', 'closure'],
          ['materialize', 'output', null],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'contrib', text: lines(t.contrib) },
            { id: 'index', text: lines(t.index) },
            { id: 'closure', text: lines(t.closure), style: logicFigureNodeStyle.important },
            { id: 'materialize', text: lines(t.materialize), style: logicFigureNodeStyle.important },
            { id: 'output', text: lines(t.output) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'contrib', target: 'index' },
          { source: 'index', target: 'closure' },
          { source: 'closure', target: 'materialize', routing: { kind: 'orthogonal' } },
          { source: 'materialize', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ProviderOverview;
