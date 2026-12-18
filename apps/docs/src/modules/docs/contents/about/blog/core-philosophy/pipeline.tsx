import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import { LegendSchema } from '@retikz/standard/presentation';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { pipelineI18n } from './pipeline.i18n';

export type PipelineProps = Readonly<{ lang?: Lang }>;

const Demo: FC<PipelineProps> = props => {
  const { lang = 'zh' } = props;
  const i18n = pipelineI18n[lang];

  return (
    <PreviewFlowDiagram
      presentation={{
        legend: LegendSchema.parse({
          namespace: 'standard',
          type: 'legend',
          content: {
            kind: 'items',
            items: [
              {
                key: 'planned',
                sample: {
                  type: 'node',
                  position: [0, 0],
                  text: i18n.planned,
                  style: { fill: 'none', stroke: 'none', textColor: 'gray', font: { size: 12 } },
                },
              },
            ],
          },
        }),
      }}
      frame={{ legendPosition: 'bottom', legendAlign: 'center' }}
      defaultFlow={{ node: { style: { fill: 'none', stroke: 'none', textColor: 'currentColor' } } }}
      layout={{ direction: 'right' }}
      routing={{ kind: 'straight' }}
    >
      <FlowLayout kind="linear" id="pipeline" direction="right" align="center">
        <FlowLayout kind="linear" id="inputs" direction="down" align="center" gap={8}>
          <FlowNodes
            items={[
              { id: 'react', text: 'React JSX' },
              { id: 'vanilla', text: 'Vanilla API' },
              { id: 'config', text: 'Config Json' },
            ]}
          />
        </FlowLayout>
        <FlowLayout kind="linear" id="pipeline-core" direction="right" align="center">
          <FlowLayout kind="linear" id="compiler" direction="down" align="center" excludeFromBounds={['persist']}>
            <FlowNodes items={[{ id: 'ir', text: 'IR (JSON)' }]} />
            <FlowNodes items={[{ id: 'persist', text: i18n.persist }]} />
          </FlowLayout>
          <FlowNodes items={[{ id: 'scene', text: 'Scene' }]} />
        </FlowLayout>
        <FlowLayout kind="linear" id="outputs" direction="down" align="center" gap={8}>
          <FlowNodes items={[{ id: 'svg', text: 'SVG' }]} />
          <FlowLayout
            kind="linear"
            id="canvas-output"
            direction="right"
            align="center"
            gap={48}
            excludeFromBounds={['formats']}
          >
            <FlowNodes items={[{ id: 'canvas', text: 'Canvas' }]} />
            <FlowNodes items={[{ id: 'formats', text: 'PNG / JPEG' }]} />
          </FlowLayout>
          <FlowNodes
            items={[
              { id: 'pdf', text: 'PDF', style: { ...logicFigureNodeStyle.disabled, textColor: 'gray' } },
              {
                id: 'office',
                text: 'Word / Excel / PPT',
                style: { ...logicFigureNodeStyle.disabled, textColor: 'gray' },
              },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'react', target: 'ir' },
          { source: 'vanilla', target: 'ir' },
          { source: 'config', target: 'ir' },
          { source: 'ir', target: 'scene' },
          { source: 'ir', target: 'persist', direction: 'both' },
          { source: 'scene', target: 'svg' },
          { source: 'scene', target: 'canvas' },
          { source: 'canvas', target: 'formats' },
          { source: 'scene', target: 'pdf', style: { stroke: 'gray' } },
          { source: 'scene', target: 'office', style: { stroke: 'gray' } },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default Demo;
