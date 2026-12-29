import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { gridLoweringI18n } from './grid-lowering.i18n';

export type GridLoweringProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** Grid IR 下沉为 Core Path / Scope 的流程 */
const GridLowering: FC<GridLoweringProps> = props => {
  const { lang = 'zh' } = props;
  const t = gridLoweringI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="grid-lowering" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'grid-ir', text: lines(t.ir) },
            { id: 'normalize', text: lines(t.normalize) },
            { id: 'lattice', text: lines(t.lattice), style: logicFigureNodeStyle.important },
            { id: 'assemble', text: lines(t.assemble) },
            { id: 'paths', text: lines(t.output) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'grid-ir', target: 'normalize' },
          { source: 'normalize', target: 'lattice' },
          { source: 'lattice', target: 'assemble' },
          { source: 'assemble', target: 'paths' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default GridLowering;
