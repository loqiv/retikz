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

import { pathStrokeBodyEmitI18n } from './path-stroke-body-emit.i18n';

/** stroke 端点箭头与线身收缩流程图的语言 */
export type PathStrokeBodyEmitProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示端点箭头保护区、lowerStrokeBody 保形切分、延迟 appearanceOf 与三路绘制包装 */
const PathStrokeBodyEmit: FC<PathStrokeBodyEmitProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathStrokeBodyEmitI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-stroke-body-emit" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="body-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-body-l', 'protected']}
        >
          <FlowNodes items={[{ id: 'hit-body-l', text: lines(t.hitBodyL), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="body-group"
            caption={{
              side: 'top',
              title: { text: t.bodyGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="body-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'contact', text: lines(t.contact) },
                  { id: 'split', text: lines(t.split), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes
            items={[{ id: 'protected', text: lines(t.protectedRange), style: logicFigureNodeStyle.secondary }]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'body-out', text: lines(t.bodyOut), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="emit-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['hit-body-e', 'lazy-paint']}
        >
          <FlowNodes items={[{ id: 'hit-body-e', text: lines(t.hitBodyE), style: logicFigureNodeStyle.secondary }]} />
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
            <FlowLayout id="emit-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'arrows-body', text: lines(t.arrowsBody), style: logicFigureNodeStyle.important },
                  { id: 'marks-labels', text: lines(t.marksLabels) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'lazy-paint', text: lines(t.lazyPaint), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'hit-body-l', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'body-group' },
          { source: 'contact', target: 'split' },
          {
            source: { id: 'protected', side: 'top' },
            target: { id: 'body-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-body-l', side: 'right' },
            target: logicFigureEndpoint('body-out', 'top', 0.35),
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'body-group', target: 'body-out' },
          {
            source: logicFigureEndpoint('body-out', 'top', 0.65),
            target: { id: 'hit-body-e', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'body-out', target: 'emit-group' },
          {
            source: { id: 'lazy-paint', side: 'top' },
            target: { id: 'emit-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hit-body-e', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'emit-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathStrokeBodyEmit;
