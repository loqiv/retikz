import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { reactPipelineI18n } from './react-pipeline.i18n';

export type ReactPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 JSX 与 IR 双输入如何经 React 收集与事件旁路汇入 Vanilla SceneRuntime 并挂载到 SVG / Canvas 宿主 */
const ReactPipeline: FC<ReactPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = reactPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="react-pipeline" kind="linear" direction="right" gap={26} align="center">
        <FlowNodes items={[{ id: 'jsx-input', text: lines(t.jsxChildren) }]} />

        <FlowLayout
          id="collect-col"
          kind="linear"
          direction="down"
          gap={20}
          align="center"
          excludeFromBounds={['collect-events']}
        >
          <FlowNodes
            items={[
              { id: 'collect-input', text: lines(t.collectInput), style: logicFigureNodeStyle.important },
              { id: 'collect-events', text: lines(t.collectEvents), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="runtime-col"
          kind="linear"
          direction="down"
          gap={20}
          align="center"
          excludeFromBounds={['providers', 'ir-input']}
        >
          <FlowNodes
            items={[
              { id: 'providers', text: lines(t.providers), style: logicFigureNodeStyle.secondary },
              { id: 'scene-runtime', text: lines(t.sceneRuntime), style: logicFigureNodeStyle.important },
              { id: 'ir-input', text: lines(t.irScene) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="hosts-stack" kind="linear" direction="down" gap={12} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'svg-host', text: lines(t.svgHost), style: logicFigureNodeStyle.important },
              { id: 'canvas-host', text: lines(t.canvasHost), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'jsx-input', target: 'collect-input' },
          {
            source: { id: 'jsx-input', side: 'bottom' },
            target: { id: 'collect-events', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'collect-input', target: 'scene-runtime' },
          {
            source: { id: 'collect-events', side: 'right' },
            target: { id: 'scene-runtime', side: 'left' },
            routing: { kind: 'orthogonal' },
            label: { text: t.edgeEventBypass, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'providers', side: 'bottom' },
            target: { id: 'scene-runtime', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'ir-input', side: 'top' },
            target: { id: 'scene-runtime', side: 'bottom' },
            label: { text: t.edgeSkipCollect, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'scene-runtime', side: 'right' },
            target: { id: 'svg-host', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'scene-runtime', side: 'right' },
            target: { id: 'canvas-host', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ReactPipeline;
