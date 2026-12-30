import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { customShapeFlowI18n } from './custom-shape-flow.i18n';

/** 自定义形状解析流程图的语言 */
export type CustomShapeFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 JSON 形状引用与运行时 ShapeRegistry 汇合后生成 Scene 图元与连接几何的过程 */
const CustomShapeFlow: FC<CustomShapeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = customShapeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="custom-shape-stages" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'ref', text: lines(t.ref) }]} />

        <FlowLayout
          id="compile-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['registry']}
        >
          <FlowNodes
            items={[
              { id: 'compile', text: lines(t.compile), style: logicFigureNodeStyle.important },
              { id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="custom-shape-outputs" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'scene', text: lines(t.scene) },
              { id: 'geometry', text: lines(t.geometry) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ref', target: 'compile' },
          { source: 'registry', target: 'compile', style: logicFigureEdgeStyle.secondary },
          { source: 'compile', target: 'scene' },
          { source: 'compile', target: 'geometry' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CustomShapeFlow;
