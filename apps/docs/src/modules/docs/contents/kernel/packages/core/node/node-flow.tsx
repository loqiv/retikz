import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { nodeFlowI18n } from './node-flow.i18n';

/** Node 三态数据结构转换、上下游上下文与 Prepared 切片图的语言 */
export type NodeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 IRNode → CanonicalNode → CompiledNode 横向数据主链、上下游上下文与 compileNode 分组 */
const NodeFlow: FC<NodeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = nodeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="node-flow" kind="linear" direction="right" gap={24} align="center">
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
          gap={18}
          align="center"
          excludeFromBounds={['compileCtx', 'prepared']}
        >
          <FlowNodes items={[{ id: 'compileCtx', text: lines(t.compileCtx), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="compile-group"
            caption={{
              side: 'top',
              title: { text: 'compileNode', textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="compile-steps" kind="linear" direction="down" gap={14} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'layout', text: lines(t.layout) },
                  { id: 'emit', text: lines(t.emit) },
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
          { source: 'layout', target: 'emit' },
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

export default NodeFlow;
