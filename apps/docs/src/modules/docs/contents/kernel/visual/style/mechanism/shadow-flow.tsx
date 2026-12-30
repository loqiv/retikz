import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { shadowFlowI18n } from './shadow-flow.i18n';

/** 阴影流程图的语言参数 */
export type ShadowFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 shadow 输入经 resolveDropShadow 解析后，随主几何分别用于投影绘制与自动取景范围估算 */
const ShadowFlow: FC<ShadowFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = shadowFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="shadow-pipeline" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'input', text: lines(t.input) },
            { id: 'resolve', text: lines(t.resolve), style: logicFigureNodeStyle.important },
            { id: 'geometry', text: lines(t.geometry) },
          ]}
        />
        <FlowLayout id="shadow-consumers" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'draw', text: lines(t.draw) },
              { id: 'bounds', text: lines(t.bounds) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'resolve' },
          { source: 'resolve', target: 'geometry' },
          { source: 'geometry', target: 'draw' },
          { source: 'geometry', target: 'bounds' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ShadowFlow;
