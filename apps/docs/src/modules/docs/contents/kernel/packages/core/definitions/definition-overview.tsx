import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { definitionOverviewI18n } from './definition-overview.i18n';

/** 能力注册与消费主链图的语言 */
export type DefinitionOverviewProps = { lang?: Lang };

const lines = (parts: readonly [string, ...Array<string>]) => [
  { text: parts[0] },
  ...parts.slice(1).map(text => ({ text, font: { size: 12 }, fill: 'gray' as const })),
];

/** 展示内置与自定义定义汇入同一注册表并经绑定后受控消费 */
const DefinitionOverview: FC<DefinitionOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = definitionOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout
        id="definition-overview"
        kind="grid"
        gap={{ row: 20, column: 24 }}
        placements={[
          ['builtins', 'registry', 'resolve', 'consume'],
          ['custom', null, null, null],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'builtins', text: lines(t.builtins) },
            { id: 'custom', text: lines(t.custom) },
            { id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.important },
            { id: 'resolve', text: lines(t.resolve) },
            { id: 'consume', text: lines(t.consume) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'builtins', target: 'registry' },
          { source: 'custom', target: 'registry', routing: { kind: '-|' } },
          { source: 'registry', target: 'resolve' },
          { source: 'resolve', target: 'consume' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DefinitionOverview;
