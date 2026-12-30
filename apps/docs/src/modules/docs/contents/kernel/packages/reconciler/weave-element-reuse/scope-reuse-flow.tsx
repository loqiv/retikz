import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeReuseFlowI18n } from './scope-reuse-flow.i18n';

/** Scope 整体复用流程图的语言 */
export type ScopeReuseFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Scope 进入前继承复用、子项返回后整体短路与 layout/clip/O(k) 包络切片复用的主链 */
const ScopeReuseFlow: FC<ScopeReuseFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeReuseFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-reuse-flow" kind="linear" direction="right" gap={44} align="center">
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

        <FlowNodes items={[{ id: 'visit-children', text: lines(t.visitChildren) }]} />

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

        <FlowNodes items={[{ id: 'slice-compile', text: lines(t.sliceCompile) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'check-resolve', side: 'top' },
            target: { id: 'run-resolve', side: 'bottom' },
            label: { text: t.changed, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'run-resolve', side: 'right' },
            target: { id: 'visit-children', side: 'top' },
            routing: { kind: '-|' },
          },
          {
            source: 'check-resolve',
            target: 'visit-children',
            label: { text: t.hit, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'visit-children', target: 'check-compile' },
          {
            source: { id: 'check-compile', side: 'bottom' },
            target: { id: 'full-reuse', side: 'top' },
            label: { text: t.hit, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'check-compile',
            target: 'slice-compile',
            label: { text: t.miss, position: 'midway', side: 'center', interrupt: true },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeReuseFlow;
