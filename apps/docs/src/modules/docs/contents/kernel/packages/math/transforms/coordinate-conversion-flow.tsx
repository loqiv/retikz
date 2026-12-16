import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram as FlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { coordinateConversionFlowI18n } from './coordinate-conversion-flow.i18n';

/** 展示围绕 CenteredShape 的双向局部与世界坐标转换 */
export type CoordinateConversionFlowI18nFigureProps = Readonly<{ lang?: Lang }>;

const Demo: FC<CoordinateConversionFlowI18nFigureProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = coordinateConversionFlowI18n[lang];

  return (
    <FlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="conversion" direction="right" align="center">
        <FlowNodes items={[{ id: 'local-point', text: i18n.label1 }]} />
        <FlowLayout kind="linear" id="left-steps" direction="down" align="center">
          <FlowNodes
            items={[
              { id: 'rotate', text: i18n.label2 },
              { id: 'inverse-rotate', text: i18n.label3 },
            ]}
          />
        </FlowLayout>
        <FlowNodes items={[{ id: 'centered-shape', text: i18n.label4, style: logicFigureNodeStyle.secondary }]} />
        <FlowLayout kind="linear" id="right-steps" direction="down" align="center">
          <FlowNodes
            items={[
              { id: 'translate', text: i18n.label5 },
              { id: 'remove-center', text: i18n.label6 },
            ]}
          />
        </FlowLayout>
        <FlowNodes items={[{ id: 'world-point', text: i18n.label7 }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'local-point', target: 'rotate' },
          { source: 'rotate', target: 'translate' },
          { source: 'translate', target: 'world-point' },
          { source: 'world-point', target: 'remove-center' },
          { source: 'remove-center', target: 'inverse-rotate' },
          { source: 'inverse-rotate', target: 'local-point' },
          { source: 'centered-shape', target: 'rotate', style: logicFigureEdgeStyle.secondary },
          { source: 'centered-shape', target: 'translate', style: logicFigureEdgeStyle.secondary },
          { source: 'centered-shape', target: 'remove-center', style: logicFigureEdgeStyle.secondary },
          { source: 'centered-shape', target: 'inverse-rotate', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </FlowDiagram>
  );
};

export default Demo;
