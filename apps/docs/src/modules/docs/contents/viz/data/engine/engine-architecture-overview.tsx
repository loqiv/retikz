import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { engineArchitectureOverviewI18n } from './engine-architecture-overview.i18n';

/** 计算内核双轨架构图的语言参数 */
export type EngineArchitectureOverviewProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示静态变换链解析 + 纯同步算子内核与松耦合比例尺内核的职责边界 */
const EngineArchitectureOverview: FC<EngineArchitectureOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = engineArchitectureOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="engine-overview" kind="linear" direction="right" gap={56} align="start">
        <FlowLayout id="col-transform" kind="linear" direction="down" gap={20} align="center">
          <FlowLayout id="row-static-in" kind="linear" direction="right" gap={16} align="center">
            <FlowNodes
              items={[
                { id: 'input', text: lines(t.input) },
                { id: 'defs', style: logicFigureNodeStyle.secondary, text: lines(t.defs) },
              ]}
            />
          </FlowLayout>

          <FlowLayout
            id="transform-spine"
            kind="linear"
            direction="down"
            gap={20}
            align="center"
            itemWidth="match-largest"
          >
            <FlowNodes
              items={[
                { id: 'resolve', style: logicFigureNodeStyle.important, text: lines(t.resolve) },
                { id: 'plan', style: logicFigureNodeStyle.importantData, text: lines(t.plan) },
                { id: 'ops', style: logicFigureNodeStyle.important, text: lines(t.ops) },
                { id: 'result', style: logicFigureNodeStyle.importantData, text: lines(t.result) },
              ]}
            />
          </FlowLayout>
        </FlowLayout>

        <FlowLayout id="col-scale" kind="linear" direction="down" gap={20} align="center" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'scale-in', text: lines(t.scaleIn) },
              { id: 'scale', style: logicFigureNodeStyle.important, text: lines(t.scale) },
              { id: 'scale-out', style: logicFigureNodeStyle.importantData, text: lines(t.scaleOut) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'input', side: 'bottom' },
            target: { id: 'resolve', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'defs', side: 'bottom' },
            target: { id: 'resolve', side: 'top', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: { id: 'resolve', side: 'bottom' }, target: { id: 'plan', side: 'top' } },
          { source: { id: 'plan', side: 'bottom' }, target: { id: 'ops', side: 'top' } },
          { source: { id: 'ops', side: 'bottom' }, target: { id: 'result', side: 'top' } },
          { source: { id: 'scale-in', side: 'bottom' }, target: { id: 'scale', side: 'top' } },
          { source: { id: 'scale', side: 'bottom' }, target: { id: 'scale-out', side: 'top' } },
          {
            source: { id: 'result', side: 'right' },
            target: { id: 'scale', side: 'left' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
            label: { text: t.edgeSample, textColor: 'gray', font: { size: 11 } },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default EngineArchitectureOverview;
