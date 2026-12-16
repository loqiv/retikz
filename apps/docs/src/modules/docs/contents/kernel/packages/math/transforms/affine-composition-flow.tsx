import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { affineCompositionFlowI18n } from './affine-composition-flow.i18n';

/** 展示二维仿射矩阵的组合与应用顺序 */
export type AffineCompositionFlowI18nFigureProps = Readonly<{ lang?: Lang }>;

const Demo: FC<AffineCompositionFlowI18nFigureProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = affineCompositionFlowI18n[lang];

  return (
    <FlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="affine" direction="right" align="center">
        <FlowLayout kind="linear" id="composition" direction="right" align="center">
          <FlowLayout kind="linear" id="matrix-inputs" direction="down" align="center">
            <FlowNodes
              items={[
                { id: 'inner', text: i18n.label1 },
                { id: 'outer', text: i18n.label2 },
              ]}
            />
          </FlowLayout>
          <FlowNodes items={[{ id: 'compose', text: i18n.label3, style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'combined-matrix', text: i18n.label4 }]} />
        </FlowLayout>
        <FlowLayout kind="linear" id="application" direction="down" align="center" gap={32}>
          <FlowNodes items={[{ id: 'point', text: i18n.label5 }]} />
          <FlowNodes items={[{ id: 'apply', text: i18n.label6, style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'result', text: i18n.label7 }]} />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'inner', target: 'compose' },
          { source: 'outer', target: 'compose' },
          { source: 'compose', target: 'combined-matrix' },
          { source: 'point', target: 'apply' },
          { source: 'combined-matrix', target: 'apply', style: logicFigureEdgeStyle.secondary },
          { source: 'apply', target: 'result' },
        ]}
      />
    </FlowDiagram>
  );
};

export default Demo;
