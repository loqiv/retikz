import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { polygonNodeFlowI18n } from './polygon-node-flow.i18n';

/** 多边形内容外接与轮廓消费流程图的语言 */
export type PolygonNodeFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示多边形 Node 从内容内框计算外接半径、应用圆角并同时服务绘制与边界求交的过程 */
const PolygonNodeFlow: FC<PolygonNodeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = polygonNodeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="polygon-stages" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'inner-box', text: lines(t.innerBox) }]} />

        <FlowLayout
          id="fit-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['shape-params']}
        >
          <FlowNodes
            items={[
              { id: 'fit', text: lines(t.fit) },
              { id: 'shape-params', text: lines(t.shapeParams), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="contour-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['rounding']}
        >
          <FlowNodes
            items={[
              { id: 'contour', text: lines(t.contour), style: logicFigureNodeStyle.important },
              { id: 'rounding', text: lines(t.rounding), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="polygon-outputs" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'scene-path', text: lines(t.scenePath) },
              { id: 'boundary-hit', text: lines(t.boundaryHit) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'inner-box', target: 'fit' },
          { source: 'shape-params', target: 'fit', style: logicFigureEdgeStyle.secondary },
          { source: 'fit', target: 'contour' },
          { source: 'rounding', target: 'contour', style: logicFigureEdgeStyle.secondary },
          { source: 'contour', target: 'scene-path', label: t.emit },
          { source: 'contour', target: 'boundary-hit', label: t.intersect },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PolygonNodeFlow;
