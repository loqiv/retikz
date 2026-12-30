import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { surfaceLoweringI18n } from './surface-lowering.i18n';

export type SurfaceLoweringProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** Surface 从 IR 探测唯一 child 并下沉为 Core Scope 的流程 */
const SurfaceLowering: FC<SurfaceLoweringProps> = props => {
  const { lang = 'zh' } = props;
  const t = surfaceLoweringI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="surface-lowering" kind="linear" direction="right" align="center">
        <FlowNodes
          items={[
            { id: 'ir', text: lines(t.ir) },
            { id: 'probe', text: lines(t.probe) },
          ]}
        />
        <FlowLayout id="replay-col" kind="linear" direction="down" align="center" gap={14} excludeFromBounds={['clip']}>
          <FlowNodes
            items={[
              { id: 'replay', text: lines(t.replay), style: logicFigureNodeStyle.important },
              { id: 'clip', text: lines(t.clip), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
        <FlowNodes items={[{ id: 'output', text: lines(t.output) }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'probe' },
          { source: 'probe', target: 'replay' },
          {
            source: { id: 'clip', side: 'top' },
            target: { id: 'replay', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'replay', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SurfaceLowering;
