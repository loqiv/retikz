import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { drawAnatomyI18n } from './draw-anatomy.i18n';

/** 绘制关系图的语言 */
export type DrawAnatomyProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Draw/way 与 Step 汇入统一 Path，以及随路径附着的箭头、标记与标签 */
const DrawAnatomy: FC<DrawAnatomyProps> = props => {
  const { lang = 'zh' } = props;
  const t = drawAnatomyI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="draw-anatomy" kind="linear" direction="right" align="center">
        <FlowLayout id="path-entries" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'draw', text: lines(t.draw) },
              { id: 'step', text: lines(t.step) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'path', text: lines(t.path), style: logicFigureNodeStyle.important }]} />

        <FlowLayout id="path-attachments" kind="linear" direction="down" gap={12} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'arrow', text: lines(t.arrow), style: logicFigureNodeStyle.secondary },
              { id: 'mark', text: lines(t.mark), style: logicFigureNodeStyle.secondary },
              { id: 'label', text: lines(t.label), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'draw', target: 'path', label: t.expand },
          { source: 'step', target: 'path' },
          { source: 'path', target: 'arrow', style: logicFigureEdgeStyle.secondary },
          { source: 'path', target: 'mark', style: logicFigureEdgeStyle.secondary },
          { source: 'path', target: 'label', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DrawAnatomy;
