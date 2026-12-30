import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { rootBlocksFlowI18n } from './root-blocks-flow.i18n';

/** 32 项根输出分块组装流程图的语言 */
export type RootBlocksFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 collectWeaveRootBlocks 按 32 项分块缓存并仅重建脏块的组装流程 */
const RootBlocksFlow: FC<RootBlocksFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = rootBlocksFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="root-blocks-flow" kind="linear" direction="right" gap={44} align="center">
        <FlowNodes items={[{ id: 'children', text: lines(t.children) }]} />

        <FlowLayout id="blocks-col" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'block-0', text: lines(t.block0), style: logicFigureNodeStyle.secondary },
              { id: 'block-1', text: lines(t.block1), style: logicFigureNodeStyle.important },
              { id: 'block-2', text: lines(t.block2), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'merge', text: lines(t.merge) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'children', side: 'top' },
            target: { id: 'block-0', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.reuse, position: 0.72, side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'children',
            target: 'block-1',
            label: { text: t.rebuild, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'children', side: 'bottom' },
            target: { id: 'block-2', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.reuse, position: 0.72, side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'block-0', side: 'right' },
            target: { id: 'merge', side: 'top' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'block-1', target: 'merge' },
          {
            source: { id: 'block-2', side: 'right' },
            target: { id: 'merge', side: 'bottom' },
            routing: { kind: '-|' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default RootBlocksFlow;
