import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { entryStageFlowI18n } from './entry-stage-flow.i18n';

/** Weave 条目阶段状态计算与跳过流程图的语言 */
export type EntryStageFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示单条目 origin → resolve → compile → contribution 的阶段计算与相同内容跳过路径 */
const EntryStageFlow: FC<EntryStageFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = entryStageFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="entry-stage-flow" kind="linear" direction="right" gap={56} align="center">
        <FlowNodes items={[{ id: 'origin', text: lines(t.origin) }]} />

        <FlowLayout
          id="resolve-col"
          kind="linear"
          direction="down"
          gap={22}
          align="center"
          excludeFromBounds={['compute-resolve']}
        >
          <FlowNodes
            items={[
              { id: 'compute-resolve', text: lines(t.computeResolve) },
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
          excludeFromBounds={['compute-compile']}
        >
          <FlowNodes
            items={[
              { id: 'check-compile', text: lines(t.checkCompile), style: logicFigureNodeStyle.important },
              { id: 'compute-compile', text: lines(t.computeCompile) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'contribution', text: lines(t.contribution) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'origin', target: 'check-resolve' },
          {
            source: { id: 'check-resolve', side: 'top' },
            target: { id: 'compute-resolve', side: 'bottom' },
            label: { text: t.changed, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'compute-resolve', side: 'right' },
            target: { id: 'check-compile', side: 'top' },
            routing: { kind: '-|' },
          },
          {
            source: 'check-resolve',
            target: 'check-compile',
            label: { text: t.sameSkip, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'check-compile', side: 'bottom' },
            target: { id: 'compute-compile', side: 'top' },
            label: { text: t.changed, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'compute-compile', side: 'right' },
            target: { id: 'contribution', side: 'bottom' },
            routing: { kind: '-|' },
          },
          {
            source: 'check-compile',
            target: 'contribution',
            label: { text: t.sameSkip, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default EntryStageFlow;
