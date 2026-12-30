import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { coordinateFlowI18n } from './coordinate-flow.i18n';

/** 坐标三态数据结构转换与共享求值上下文图的语言 */
export type CoordinateFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 IRCoordinate → CanonicalCoordinate → CompiledCoordinate 横向主链与上下文复用分支 */
const CoordinateFlow: FC<CoordinateFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = coordinateFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="coordinate-flow" kind="linear" direction="right" gap={24} align="center">
        <FlowNodes
          items={[
            { id: 'ir', text: lines(t.ir), style: logicFigureNodeStyle.important },
            { id: 'resolve', text: lines(t.resolve) },
            { id: 'canon', text: lines(t.canon), style: logicFigureNodeStyle.important },
          ]}
        />
        <FlowLayout id="compile-column" kind="linear" direction="down" gap={22} align="end" excludeFromBounds={['ctx']}>
          <FlowNodes
            items={[
              { id: 'compile', text: lines(t.compile) },
              { id: 'ctx', text: lines(t.ctx), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
        <FlowLayout
          id="output-column"
          kind="linear"
          direction="down"
          gap={22}
          align="start"
          excludeFromBounds={['target']}
        >
          <FlowNodes
            items={[
              { id: 'compiled', text: lines(t.compiled), style: logicFigureNodeStyle.important },
              { id: 'target', text: lines(t.target), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'resolve' },
          { source: 'resolve', target: 'canon' },
          { source: 'canon', target: 'compile' },
          { source: 'compile', target: 'compiled' },
          {
            source: { id: 'ctx', side: 'top' },
            target: { id: 'compile', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'ctx', target: 'target', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CoordinateFlow;
