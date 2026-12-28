import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { runtimeOverviewI18n } from './runtime-overview.i18n';

/** 执行与溯源架构总览图的语言参数 */
export type RuntimeOverviewProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 横向展示同步管线与异步执行器如何共用 DataTransformResolution 与按需溯源血缘层 */
const RuntimeOverview: FC<RuntimeOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = runtimeOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="runtime-overview" kind="linear" direction="right" gap={36} align="center">
        <FlowNodes items={[{ id: 'plan', style: logicFigureNodeStyle.importantData, text: lines(t.plan) }]} />

        <FlowLayout id="col-tracks" kind="linear" direction="down" gap={22} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'sync', style: logicFigureNodeStyle.important, text: lines(t.sync) },
              { id: 'prov', style: logicFigureNodeStyle.secondary, text: lines(t.prov) },
              { id: 'async', style: logicFigureNodeStyle.important, text: lines(t.async) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'out', style: logicFigureNodeStyle.importantData, text: lines(t.out) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'plan', side: 'right', overlap: 'separate' },
            target: { id: 'sync', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'plan', side: 'right', overlap: 'separate' },
            target: { id: 'async', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'sync', side: 'right' },
            target: { id: 'out', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'async', side: 'right' },
            target: { id: 'out', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'prov', side: 'top' },
            target: { id: 'sync', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'prov', side: 'bottom' },
            target: { id: 'async', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default RuntimeOverview;
