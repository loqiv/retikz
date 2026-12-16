import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { principlesRegistryI18n } from './principles-registry.i18n';

export type PrinciplesRegistryProps = { lang?: Lang };

const Demo: FC<PrinciplesRegistryProps> = props => {
  const text = principlesRegistryI18n[props.lang ?? 'zh'];
  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="registry-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowGroup
          id="definition-contract"
          caption={{ title: { text: 'XxxDefinition', textColor: 'gray', font: { size: 12, weight: 'normal' } } }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={12}
          cornerRadius={4}
        >
          <FlowLayout id="definitions" kind="linear" direction="down" gap={24} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'builtins', text: text.builtins, style: logicFigureNodeStyle.important },
                { id: 'custom', text: text.custom, style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
        <FlowNodes
          items={[
            { id: 'resolver', text: text.resolver },
            { id: 'registry', text: text.registry, style: logicFigureNodeStyle.importantData },
            { id: 'consumer', text: text.consumer },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'builtins', target: 'resolver' },
          { source: 'custom', target: 'resolver' },
          { source: 'resolver', target: 'registry' },
          { source: 'registry', target: 'consumer' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default Demo;
