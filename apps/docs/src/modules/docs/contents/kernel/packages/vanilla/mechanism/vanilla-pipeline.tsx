import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { vanillaPipelineI18n } from './vanilla-pipeline.i18n';

export type VanillaPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 InputScene、IRScene、Scene 三类输入如何在 Vanilla 归一化、会话编译与双输出间分流 */
const VanillaPipeline: FC<VanillaPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = vanillaPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="vanilla-pipeline" kind="linear" direction="right" gap={26} align="center">
        <FlowNodes items={[{ id: 'input-scene', text: lines(t.inputScene) }]} />

        <FlowLayout
          id="normalize-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['embed-adapter']}
        >
          <FlowNodes
            items={[
              { id: 'embed-adapter', text: lines(t.embedAdapter), style: logicFigureNodeStyle.secondary },
              { id: 'normalize-step', text: lines(t.normalize), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="runtime-col"
          kind="linear"
          direction="down"
          gap={26}
          align="center"
          excludeFromBounds={['ir-scene']}
        >
          <FlowNodes
            items={[
              { id: 'runtime-step', text: lines(t.runtime), style: logicFigureNodeStyle.important },
              { id: 'ir-scene', text: lines(t.irScene) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="output-col"
          kind="linear"
          direction="down"
          gap={26}
          align="center"
          excludeFromBounds={['compiled-scene']}
        >
          <FlowLayout id="outputs-stack" kind="linear" direction="down" gap={12} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'dom-view', text: lines(t.domView), style: logicFigureNodeStyle.important },
                { id: 'ssr-output', text: lines(t.ssr), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
          <FlowNodes items={[{ id: 'compiled-scene', text: lines(t.compiledScene) }]} />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input-scene', target: 'normalize-step' },
          {
            source: { id: 'embed-adapter', side: 'bottom' },
            target: { id: 'normalize-step', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'normalize-step', target: 'runtime-step' },
          {
            source: { id: 'ir-scene', side: 'top' },
            target: { id: 'runtime-step', side: 'bottom' },
            label: { text: t.edgeSkipNormalize, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'runtime-step', side: 'right' },
            target: { id: 'dom-view', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'runtime-step', side: 'right' },
            target: { id: 'ssr-output', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'compiled-scene', side: 'top' },
            target: { id: 'ssr-output', side: 'bottom' },
            label: { text: t.edgeSkipCompile, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default VanillaPipeline;
