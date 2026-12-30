import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { leafNodeFlowI18n } from './leaf-node-flow.i18n';

/** Node 叶子组装流程图的显示语言 */
export type LeafNodeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Node 从读取 runtime、调用 Core 解析与编译，到 assembleNode 多路回填的完整流程 */
const LeafNodeFlow: FC<LeafNodeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = leafNodeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="leaf-node-flow" kind="linear" direction="right" gap={28} align="center">
        <FlowLayout
          id="node-resolve-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['rt-read']}
        >
          <FlowNodes items={[{ id: 'resolve', text: lines(t.resolve) }]} />
          <FlowNodes items={[{ id: 'rt-read', text: lines(t.rtRead), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowLayout
          id="node-compile-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['ws-io']}
        >
          <FlowNodes items={[{ id: 'compile', text: lines(t.compile), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'ws-io', text: lines(t.wsIo), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowGroup
          id="assemble-group"
          caption={{
            side: 'top',
            title: { text: t.assembleGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="assemble-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'write-ns', text: lines(t.writeNs), style: logicFigureNodeStyle.important },
                { id: 'write-draw', text: lines(t.writeDraw) },
                { id: 'write-layout', text: lines(t.writeLayout) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'resolve', target: 'compile' },
          { source: 'compile', target: 'assemble-group' },
          { source: 'rt-read', target: 'resolve', style: logicFigureEdgeStyle.secondary },
          { source: 'ws-io', target: 'compile', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LeafNodeFlow;
