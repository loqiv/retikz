import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { scopeFlowI18n } from './scope-flow.i18n';

/** Scope 三态数据结构转换、上下游上下文与两段编译主链图的语言 */
export type ScopeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 IRScope → CanonicalScope → CompiledScope 横向主链、上下游上下文与跨子树两段编译分组 */
const ScopeFlow: FC<ScopeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = scopeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="scope-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'ir', text: lines(t.ir), style: logicFigureNodeStyle.important }]} />
        <FlowLayout
          id="resolve-column"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['resolveCtx']}
        >
          <FlowNodes
            items={[
              { id: 'resolveCtx', text: lines(t.resolveCtx), style: logicFigureNodeStyle.secondary },
              { id: 'resolve', text: lines(t.resolve) },
            ]}
          />
        </FlowLayout>
        <FlowNodes items={[{ id: 'canon', text: lines(t.canon), style: logicFigureNodeStyle.important }]} />
        <FlowLayout
          id="compile-column"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['compileCtx', 'prepared']}
        >
          <FlowNodes items={[{ id: 'compileCtx', text: lines(t.compileCtx), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="compile-group"
            caption={{
              side: 'top',
              title: { text: t.groupCaption, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="compile-steps" kind="linear" direction="down" gap={12} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'prep', text: lines(t.prep) },
                  { id: 'subtree', text: lines(t.subtree), style: logicFigureNodeStyle.secondary },
                  { id: 'compile', text: lines(t.compile) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
          <FlowNodes items={[{ id: 'prepared', text: lines(t.prepared), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>
        <FlowNodes items={[{ id: 'compiled', text: lines(t.compiled), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'resolve' },
          {
            source: { id: 'resolveCtx', side: 'bottom' },
            target: { id: 'resolve', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'resolve', target: 'canon' },
          { source: 'canon', target: 'compile-group' },
          {
            source: { id: 'compileCtx', side: 'bottom' },
            target: { id: 'compile-group', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'prep', target: 'subtree' },
          { source: 'subtree', target: 'compile' },
          { source: 'compile-group', target: 'compiled' },
          {
            source: { id: 'prepared', side: 'top' },
            target: { id: 'compile-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ScopeFlow;
