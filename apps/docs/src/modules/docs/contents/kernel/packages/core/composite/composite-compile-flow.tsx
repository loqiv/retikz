import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeCompileFlowI18n } from './composite-compile-flow.i18n';

/** Composite 双向编译协议概念流程图的语言 */
export type CompositeCompileFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Composite 的双求值模式、隔离试算、children/patches 输出与 preflight 原子提交 */
const CompositeCompileFlow: FC<CompositeCompileFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeCompileFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-compile-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="middle-paths"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['contrib']}
        >
          <FlowNodes items={[{ id: 'contrib', text: lines(t.contrib), style: logicFigureNodeStyle.secondary }]} />
          <FlowLayout id="layout-row" kind="linear" direction="right" gap={16} align="center">
            <FlowLayout
              id="probe-col"
              kind="linear"
              direction="down"
              gap={14}
              align="center"
              excludeFromBounds={['runtime']}
            >
              <FlowNodes
                items={[
                  { id: 'probe', text: lines(t.probe) },
                  { id: 'runtime', text: lines(t.runtime), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>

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
              <FlowLayout id="emit-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
                <FlowNodes
                  items={[
                    { id: 'children-out', text: lines(t.childrenOut), style: logicFigureNodeStyle.important },
                    { id: 'patches-out', text: lines(t.patchesOut), style: logicFigureNodeStyle.important },
                  ]}
                />
              </FlowLayout>
            </FlowGroup>

            <FlowNodes items={[{ id: 'preflight', text: lines(t.preflight) }]} />
          </FlowLayout>
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: { id: 'entry', side: 'top' }, target: { id: 'contrib', side: 'left' }, routing: { kind: '|-' } },
          { source: 'entry', target: 'probe' },
          {
            source: { id: 'runtime', side: 'top' },
            target: { id: 'probe', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'probe', target: 'emit-group' },
          { source: 'emit-group', target: 'preflight' },
          { source: { id: 'contrib', side: 'right' }, target: { id: 'output', side: 'top' }, routing: { kind: '-|' } },
          { source: 'preflight', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeCompileFlow;
