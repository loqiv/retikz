import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { themeFlowI18n } from './theme-flow.i18n';

export type ThemeFlowProps = { lang?: Lang };

const Demo: FC<ThemeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = themeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="theme-flow" kind="linear" direction="right" gap={30}>
        <FlowNodes
          items={[
            { id: 'input', text: i18n.input },
            { id: 'process', text: i18n.process },
            { id: 'output', text: i18n.output },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'process' },
          { source: 'process', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default Demo;
