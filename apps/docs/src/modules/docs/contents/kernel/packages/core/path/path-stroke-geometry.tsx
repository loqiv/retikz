import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEndpoint,
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathStrokeGeometryI18n } from './path-stroke-geometry.i18n';

/** stroke 几何降级与按需弧长流程图的语言 */
export type PathStrokeGeometryProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 lowerStrokePathGeometry 的游标降级、连接面裁剪、圆角双命令缓冲与按需弧长定位模型 */
const PathStrokeGeometry: FC<PathStrokeGeometryProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathStrokeGeometryI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-stroke-geometry" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="lower-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-geom', 'clip-guard']}
        >
          <FlowNodes items={[{ id: 'hit-geom', text: lines(t.hitGeom), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="lower-group"
            caption={{
              side: 'top',
              title: { text: t.lowerGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="lower-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'cursor', text: lines(t.cursor), style: logicFigureNodeStyle.important },
                  { id: 'round', text: lines(t.round) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'clip-guard', text: lines(t.clipGuard), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'geom-out', text: lines(t.geomOut), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="metrics-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['skip-metrics', 'orig-metrics']}
        >
          <FlowNodes
            items={[{ id: 'skip-metrics', text: lines(t.skipMetrics), style: logicFigureNodeStyle.secondary }]}
          />
          <FlowGroup
            id="metrics-group"
            caption={{
              side: 'top',
              title: { text: t.metricsGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="metrics-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'metrics', text: lines(t.metrics), style: logicFigureNodeStyle.important },
                  { id: 'positions', text: lines(t.positions) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes
            items={[{ id: 'orig-metrics', text: lines(t.origMetrics), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-geom', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'lower-group' },
          { source: 'cursor', target: 'round' },
          {
            source: { id: 'clip-guard', side: 'top' },
            target: { id: 'lower-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-geom', side: 'right' },
            target: logicFigureEndpoint('geom-out', 'top', 0.35),
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'lower-group', target: 'geom-out' },
          {
            source: logicFigureEndpoint('geom-out', 'top', 0.65),
            target: { id: 'skip-metrics', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'geom-out', target: 'metrics-group' },
          { source: 'metrics', target: 'positions' },
          {
            source: { id: 'orig-metrics', side: 'top' },
            target: { id: 'metrics-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'skip-metrics', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'metrics-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathStrokeGeometry;
