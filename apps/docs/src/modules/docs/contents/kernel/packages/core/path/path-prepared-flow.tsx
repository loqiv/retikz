import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathPreparedFlowI18n } from './path-prepared-flow.i18n';

/** Path Prepared 缓存命中路径流程图的语言 */
export type PathPreparedFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示 compilePath 与内置 compileStrokePath 的顶层整体短路、阶段 overall 短路与全部局部切片命中路径 */
const PathPreparedFlow: FC<PathPreparedFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathPreparedFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-prepared-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="targets-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-targets']}
        >
          <FlowNodes
            items={[
              { id: 'hit-targets', text: lines(t.hitTargets), style: logicFigureNodeStyle.secondary },
              { id: 'bind', text: lines(t.bind) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'bound', text: lines(t.bound), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="stroke-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['bottom-bypasses']}
        >
          <FlowLayout id="stroke-row" kind="linear" direction="right" gap={18} align="center">
            <FlowLayout
              id="layout-col"
              kind="linear"
              direction="down"
              gap={16}
              align="center"
              excludeFromBounds={['hit-layout-all']}
            >
              <FlowNodes
                items={[{ id: 'hit-layout-all', text: lines(t.hitLayoutAll), style: logicFigureNodeStyle.secondary }]}
              />
              <FlowGroup
                id="layout-group"
                caption={{
                  side: 'top',
                  title: { text: t.layoutGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
                }}
                border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
                padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
                cornerRadius={6}
              >
                <FlowLayout id="layout-hits" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                  <FlowNodes
                    items={[
                      { id: 'hit-geom', text: lines(t.hitGeom), style: logicFigureNodeStyle.important },
                      { id: 'hit-metrics', text: lines(t.hitMetrics) },
                      { id: 'hit-deco-l', text: lines(t.hitDecoL) },
                      { id: 'hit-body-l', text: lines(t.hitBodyL) },
                    ]}
                  />
                </FlowLayout>
              </FlowGroup>
            </FlowLayout>

            <FlowGroup
              id="emit-group"
              caption={{
                side: 'top',
                title: { text: t.emitGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
              }}
              border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
              padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
              cornerRadius={6}
            >
              <FlowLayout id="emit-hits" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                <FlowNodes
                  items={[
                    { id: 'hit-e-labels', text: lines(t.hitELabels) },
                    { id: 'hit-e-marks', text: lines(t.hitEMarks) },
                    { id: 'hit-e-body', text: lines(t.hitEBody), style: logicFigureNodeStyle.important },
                    { id: 'hit-e-wrap', text: lines(t.hitEWrap), style: logicFigureNodeStyle.secondary },
                  ]}
                />
              </FlowLayout>
            </FlowGroup>
          </FlowLayout>

          <FlowLayout id="bottom-bypasses" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'hit-stroke-emit', text: lines(t.hitStrokeEmit), style: logicFigureNodeStyle.secondary },
                { id: 'hit-top-emit', text: lines(t.hitTopEmit), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-targets', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'bind' },
          {
            source: { id: 'hit-targets', side: 'right' },
            target: { id: 'bound', anchor: { side: 'top', fraction: 0.35 } },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'bind', target: 'bound' },
          {
            source: { id: 'bound', anchor: { side: 'top', fraction: 0.65 } },
            target: { id: 'hit-layout-all', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'bound', target: 'layout-group' },
          { source: 'hit-geom', target: 'hit-metrics' },
          { source: 'hit-metrics', target: 'hit-deco-l' },
          { source: 'hit-deco-l', target: 'hit-body-l' },
          {
            source: { id: 'hit-layout-all', side: 'right' },
            target: { id: 'emit-group', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'layout-group', target: 'emit-group' },
          { source: 'emit-group', target: 'output' },
          {
            source: { id: 'bound', side: 'bottom' },
            target: { id: 'hit-stroke-emit', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-stroke-emit', side: 'right' },
            target: { id: 'output', anchor: { side: 'bottom', fraction: 0.35 } },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'entry', side: 'bottom' },
            target: { id: 'hit-top-emit', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-top-emit', side: 'right' },
            target: { id: 'output', anchor: { side: 'bottom', fraction: 0.65 } },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathPreparedFlow;
