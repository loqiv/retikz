import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { coordinateReuseFlowI18n } from './coordinate-reuse-flow.i18n';

/** Coordinate 复用流程图的语言 */
export type CoordinateReuseFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 executeWeaveCoordinate 的 resolve 与 compile 两段短路判定及未命中重算主链 */
const CoordinateReuseFlow: FC<CoordinateReuseFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = coordinateReuseFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="coordinate-reuse-flow" kind="linear" direction="right" gap={48} align="center">
        <FlowNodes items={[{ id: 'input', text: lines(t.input) }]} />

        <FlowLayout
          id="resolve-col"
          kind="linear"
          direction="down"
          gap={22}
          align="center"
          excludeFromBounds={['run-resolve']}
        >
          <FlowNodes
            items={[
              { id: 'run-resolve', text: lines(t.runResolve) },
              { id: 'check-resolve', text: lines(t.checkResolve), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="compile-col"
          kind="linear"
          direction="down"
          gap={22}
          align="center"
          excludeFromBounds={['full-reuse']}
        >
          <FlowNodes
            items={[
              { id: 'check-compile', text: lines(t.checkCompile), style: logicFigureNodeStyle.important },
              { id: 'full-reuse', text: lines(t.fullReuse), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'run-compile', text: lines(t.runCompile) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input', target: 'check-resolve' },
          {
            source: { id: 'check-resolve', side: 'top' },
            target: { id: 'run-resolve', side: 'bottom' },
            label: { text: t.changed, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'run-resolve', side: 'right' },
            target: { id: 'check-compile', side: 'top' },
            routing: { kind: '-|' },
          },
          {
            source: 'check-resolve',
            target: 'check-compile',
            label: { text: t.hit, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'check-compile', side: 'bottom' },
            target: { id: 'full-reuse', side: 'top' },
            label: { text: t.hit, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'check-compile',
            target: 'run-compile',
            label: { text: t.miss, position: 'midway', side: 'center', interrupt: true },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CoordinateReuseFlow;
