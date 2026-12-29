import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { textNormalizationI18n } from './text-normalization.i18n';

/** 行归一化流程图的语言 */
export type TextNormalizationProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Node 正文输入从 text 或 JSX children 归一为统一 IRLine 契约的过程 */
const TextNormalization: FC<TextNormalizationProps> = props => {
  const { lang = 'zh' } = props;
  const t = textNormalizationI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="text-normalization" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'input', text: lines(t.input) },
            { id: 'check', text: lines(t.check) },
            { id: 'collect', text: lines(t.collect), style: logicFigureNodeStyle.important },
            { id: 'output', text: lines(t.output) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'check' },
          { source: 'check', target: 'collect' },
          { source: 'collect', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TextNormalization;
