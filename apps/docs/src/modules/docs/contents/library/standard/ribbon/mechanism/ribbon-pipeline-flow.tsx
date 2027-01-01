import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { ribbonPipelineFlowI18n } from './ribbon-pipeline-flow.i18n';

export type RibbonPipelineFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Ribbon 五步单向编译管线与快速路径/按需测量边界 */
const RibbonPipelineFlow: FC<RibbonPipelineFlowProps> = ({ lang = 'zh' }) => {
  const t = ribbonPipelineFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="ribbon-pipeline" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'resolve', text: lines(t.resolve) }]} />
        <FlowNodes
          items={[{ id: 'spine-width', text: lines(t.spineWidth), style: logicFigureNodeStyle.importantData }]}
        />
        <FlowNodes items={[{ id: 'sections', text: lines(t.sections) }]} />

        <FlowLayout
          id="outline-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['outline-modes']}
        >
          <FlowNodes
            items={[
              { id: 'outline', text: lines(t.outline), style: logicFigureNodeStyle.important },
              { id: 'outline-modes', text: lines(t.outlineModes), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="layout-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['skip-measure']}
        >
          <FlowNodes
            items={[
              { id: 'layout', text: lines(t.layout) },
              { id: 'skip-measure', text: lines(t.skipMeasure), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'resolve', target: 'spine-width' },
          { source: 'spine-width', target: 'sections' },
          { source: 'sections', target: 'outline' },
          { source: 'outline-modes', target: 'outline', style: logicFigureEdgeStyle.secondary },
          { source: 'outline', target: 'layout' },
          { source: 'skip-measure', target: 'layout', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default RibbonPipelineFlow;
