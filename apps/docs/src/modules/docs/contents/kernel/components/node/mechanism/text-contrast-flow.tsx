import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { textContrastFlowI18n } from './text-contrast-flow.i18n';

/** 自动对比色判定流程图的语言 */
export type TextContrastFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 NodeTextColor.Contrast 根据最终背景填充判定黑白对比色或回退 currentColor 的分支 */
const TextContrastFlow: FC<TextContrastFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = textContrastFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="contrast-stages" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'fill', text: lines(t.fill) },
            { id: 'decide', text: lines(t.decide), style: logicFigureNodeStyle.important },
          ]}
        />

        <FlowLayout
          id="contrast-outcomes"
          kind="linear"
          direction="down"
          gap={18}
          itemWidth="match-largest"
          excludeFromBounds={['fallback']}
        >
          <FlowNodes
            items={[
              { id: 'contrast', text: lines(t.contrast) },
              { id: 'fallback', text: lines(t.fallback), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'fill', target: 'decide' },
          { source: 'decide', target: 'contrast', label: t.yes },
          {
            source: 'decide',
            target: 'fallback',
            routing: { kind: '|-' },
            label: { text: t.no, position: 0.72 },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TextContrastFlow;
