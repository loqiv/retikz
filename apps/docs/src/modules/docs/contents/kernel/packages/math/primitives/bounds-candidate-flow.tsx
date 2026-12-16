import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { boundsCandidateFlowI18n } from './bounds-candidate-flow.i18n';

/** 展示不同几何输入如何汇入候选点集，再计算边界 */
export type BoundsCandidateFlowI18nFigureProps = Readonly<{ lang?: Lang }>;

const Demo: FC<BoundsCandidateFlowI18nFigureProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = boundsCandidateFlowI18n[lang];

  return (
    <FlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="bounds" direction="right" align="center" gap={32}>
        <FlowNodes items={[{ id: 'input', text: i18n.label1 }]} />
        <FlowLayout kind="linear" id="geometry-types" direction="down" align="center" gap={32}>
          <FlowNodes
            items={[
              { id: 'point', text: i18n.label2 },
              { id: 'curve', text: i18n.label3 },
              { id: 'shape', text: i18n.label4 },
            ]}
          />
        </FlowLayout>
        <FlowLayout kind="linear" id="candidate-geometry" direction="down" align="center" gap={32}>
          <FlowNodes
            items={[
              { id: 'direct', text: i18n.label5 },
              { id: 'extrema', text: i18n.label6 },
              { id: 'derive', text: i18n.label7 },
            ]}
          />
        </FlowLayout>
        <FlowLayout kind="linear" id="reduction" direction="right" align="center" gap={32}>
          <FlowNodes items={[{ id: 'candidates', text: i18n.label8 }]} />
          <FlowNodes items={[{ id: 'calculate-bounds', text: i18n.label9 }]} />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'point' },
          { source: 'point', target: 'direct' },
          { source: 'input', target: 'curve' },
          { source: 'curve', target: 'extrema' },
          { source: 'input', target: 'shape' },
          { source: 'shape', target: 'derive' },
          { source: 'direct', target: 'candidates' },
          { source: 'extrema', target: 'candidates' },
          { source: 'derive', target: 'candidates' },
          { source: 'candidates', target: 'calculate-bounds' },
        ]}
      />
    </FlowDiagram>
  );
};

export default Demo;
