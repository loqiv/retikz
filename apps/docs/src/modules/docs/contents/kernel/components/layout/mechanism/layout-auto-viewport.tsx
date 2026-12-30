import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { layoutAutoViewportI18n } from './layout-auto-viewport.i18n';

/** 自动视窗流程图的语言 */
export type LayoutAutoViewportProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示内容边界经 compile.padding 四边扩展生成自动视窗的主流程 */
const LayoutAutoViewport: FC<LayoutAutoViewportProps> = props => {
  const { lang = 'zh' } = props;
  const t = layoutAutoViewportI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="layout-auto-viewport" direction="right" align="center">
        <FlowNodes items={[{ id: 'bounds', text: lines(t.bounds) }]} />

        <FlowLayout
          kind="linear"
          id="padding-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['padding-config']}
        >
          <FlowNodes
            items={[
              { id: 'padding', text: lines(t.padding), style: logicFigureNodeStyle.important },
              { id: 'padding-config', text: lines(t.config), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'viewport', text: lines(t.viewport) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'bounds', target: 'padding' },
          { source: 'padding', target: 'viewport' },
          { source: 'padding-config', target: 'padding', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LayoutAutoViewport;
