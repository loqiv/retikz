import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { vanillaNormalizeFlowI18n } from './vanilla-normalize-flow.i18n';

export type VanillaNormalizeFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 normalizeScene 单遍遍历、内置图元与 Tier 2 embed 分派及嵌入绑定如何进入编译选项 */
const VanillaNormalizeFlow: FC<VanillaNormalizeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = vanillaNormalizeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="normalize-flow" kind="linear" direction="right" gap={36} align="center">
        <FlowNodes items={[{ id: 'norm-input', text: lines(t.input) }]} />

        <FlowNodes items={[{ id: 'norm-dispatch', text: lines(t.dispatch), style: logicFigureNodeStyle.important }]} />

        <FlowLayout id="branch-col" kind="linear" direction="down" gap={22} align="start" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'norm-builtin', text: lines(t.builtinBranch) },
              { id: 'norm-embed', text: lines(t.embedBranch), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="result-col" kind="linear" direction="down" gap={22} align="start" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'norm-ir', text: lines(t.irOutput), style: logicFigureNodeStyle.important },
              { id: 'norm-bindings', text: lines(t.bindingsOutput), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'norm-bind', text: lines(t.bindStep) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'norm-input', target: 'norm-dispatch' },
          {
            source: { id: 'norm-dispatch', side: 'top' },
            target: { id: 'norm-builtin', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.edgeBuiltin, position: 0.68, side: 'top' },
          },
          {
            source: { id: 'norm-dispatch', side: 'bottom' },
            target: { id: 'norm-embed', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.edgeEmbed, position: 0.68, side: 'bottom' },
          },
          { source: 'norm-builtin', target: 'norm-ir' },
          {
            source: { id: 'norm-embed', side: 'right' },
            target: { id: 'norm-ir', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          { source: 'norm-embed', target: 'norm-bindings', style: logicFigureEdgeStyle.secondary },
          {
            source: { id: 'norm-ir', side: 'right' },
            target: { id: 'norm-bind', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'norm-bindings', side: 'right' },
            target: { id: 'norm-bind', side: 'left' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default VanillaNormalizeFlow;
