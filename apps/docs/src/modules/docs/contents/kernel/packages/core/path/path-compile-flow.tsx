import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathCompileFlowI18n } from './path-compile-flow.i18n';

/** compilePath 概念流程图的语言 */
export type PathCompileFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 compilePath 的 prepared.emit 短路、目标绑定与 emitDefinedPath 宿主隔离流程 */
const PathCompileFlow: FC<PathCompileFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathCompileFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-compile-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="middle-paths"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['fast-emit']}
        >
          <FlowNodes items={[{ id: 'fast-emit', text: lines(t.fastEmit), style: logicFigureNodeStyle.secondary }]} />
          <FlowLayout id="main-row" kind="linear" direction="right" gap={16} align="center">
            <FlowLayout
              id="bind-col"
              kind="linear"
              direction="down"
              gap={14}
              align="center"
              excludeFromBounds={['prep-targets']}
            >
              <FlowNodes
                items={[
                  { id: 'bind', text: lines(t.bind) },
                  { id: 'prep-targets', text: lines(t.prepTargets), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>

            <FlowNodes items={[{ id: 'bound', text: lines(t.bound), style: logicFigureNodeStyle.important }]} />

            <FlowLayout
              id="host-col"
              kind="linear"
              direction="down"
              gap={14}
              align="center"
              excludeFromBounds={['prep-stroke']}
            >
              <FlowGroup
                id="host-group"
                caption={{
                  side: 'top',
                  title: { text: t.hostGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
                }}
                border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
                padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
                cornerRadius={6}
              >
                <FlowLayout id="host-inner" kind="linear" direction="right" gap={16} align="center">
                  <FlowLayout id="host-lanes" kind="linear" direction="down" gap={20} itemWidth="match-largest">
                    <FlowNodes
                      items={[
                        { id: 'builtin-stroke', text: lines(t.builtinStroke), style: logicFigureNodeStyle.important },
                        { id: 'custom-kind', text: lines(t.customKind) },
                      ]}
                    />
                  </FlowLayout>
                  <FlowNodes items={[{ id: 'snapshot', text: lines(t.snapshot) }]} />
                </FlowLayout>
              </FlowGroup>
              <FlowNodes
                items={[{ id: 'prep-stroke', text: lines(t.prepStroke), style: logicFigureNodeStyle.secondary }]}
              />
            </FlowLayout>
          </FlowLayout>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'entry', side: 'top' },
            target: { id: 'fast-emit', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'entry', target: 'bind' },
          {
            source: { id: 'prep-targets', side: 'top' },
            target: { id: 'bind', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'bind', target: 'bound' },
          { source: 'bound', target: 'host-group' },
          { source: 'builtin-stroke', target: 'snapshot', routing: { kind: '-|' } },
          { source: 'custom-kind', target: 'snapshot', routing: { kind: '-|' } },
          {
            source: { id: 'prep-stroke', side: 'top' },
            target: { id: 'host-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'fast-emit', side: 'right' },
            target: { id: 'output', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'host-group', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathCompileFlow;
