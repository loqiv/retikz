import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { texConversionFlowI18n } from './tex-conversion-flow.i18n';

export type TexConversionFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 按单阶段主轴 + 正下方辅助来源展示 lowerMathJaxSvg 的四步降解管线 */
const TexConversionFlow: FC<TexConversionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = texConversionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="svg-lowering-flow" kind="linear" direction="right" gap={26} align="center">
        <FlowNodes items={[{ id: 'svg-xml', text: lines(t.xml) }]} />

        <FlowLayout
          id="traverse-col"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['svg-defs']}
        >
          <FlowNodes
            items={[
              { id: 'svg-traverse', text: lines(t.traverse) },
              { id: 'svg-defs', text: lines(t.defs), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="geometry-col"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['svg-paint']}
        >
          <FlowNodes
            items={[
              { id: 'svg-geometry', text: lines(t.geometry), style: logicFigureNodeStyle.important },
              { id: 'svg-paint', text: lines(t.paint), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'svg-output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'svg-xml', target: 'svg-traverse' },
          { source: 'svg-traverse', target: 'svg-geometry' },
          { source: 'svg-geometry', target: 'svg-output' },
          {
            source: { id: 'svg-defs', side: 'top' },
            target: { id: 'svg-traverse', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'svg-paint', side: 'top' },
            target: { id: 'svg-geometry', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TexConversionFlow;
