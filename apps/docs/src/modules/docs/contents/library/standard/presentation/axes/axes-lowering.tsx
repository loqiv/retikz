import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { axesLoweringI18n } from './axes-lowering.i18n';

export type AxesLoweringProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** Axes IR 下沉为 Core 图元的流程 */
const AxesLowering: FC<AxesLoweringProps> = props => {
  const { lang = 'zh' } = props;
  const labels = axesLoweringI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="lowering-flow" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'ir', text: lines(labels[0]) },
            { id: 'definition', text: lines(labels[1]) },
            { id: 'lowering', text: lines(labels[2]), style: logicFigureNodeStyle.important },
            { id: 'core-ir', text: lines(labels[3]) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'definition' },
          { source: 'definition', target: 'lowering' },
          { source: 'lowering', target: 'core-ir' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default AxesLowering;
