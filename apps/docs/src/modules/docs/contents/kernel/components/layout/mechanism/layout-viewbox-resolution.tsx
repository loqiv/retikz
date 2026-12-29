import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { layoutViewboxResolutionI18n } from './layout-viewbox-resolution.i18n';

/** 显示尺寸推导流程图的语言 */
export type LayoutViewboxResolutionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示视窗宽高比与单轴显式输入汇合推导出另一轴显示尺寸 */
const LayoutViewboxResolution: FC<LayoutViewboxResolutionProps> = props => {
  const { lang = 'zh' } = props;
  const t = layoutViewboxResolutionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="viewport-sizing" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'selection', text: lines(t.select) },
            { id: 'range', text: lines(t.range) },
          ]}
        />

        <FlowLayout
          kind="linear"
          id="display-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['sizing']}
        >
          <FlowNodes
            items={[
              { id: 'display', text: lines(t.display), style: logicFigureNodeStyle.important },
              { id: 'sizing', text: lines(t.sizing), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'selection', target: 'range' },
          { source: 'range', target: 'display' },
          { source: 'sizing', target: 'display', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LayoutViewboxResolution;
