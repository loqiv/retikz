import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { contextNarrowingI18n } from './context-narrowing.i18n';

/** 编译上下文投影与内部窄化图的语言 */
export type ContextNarrowingProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示驱动层宽运行环境投影为 Core 窄上下文，并在 layout 与 emit 间按 Pick/Omit 拆分 */
const ContextNarrowing: FC<ContextNarrowingProps> = props => {
  const { lang = 'zh' } = props;
  const t = contextNarrowingI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'down' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout
        id="context-narrowing"
        kind="grid"
        gap={{ row: 28, column: 36 }}
        placements={[
          ['runtime', 'resolveCtx', 'resolve'],
          [null, 'compileCtx', 'layout'],
          [null, null, 'emit'],
        ]}
      >
        <FlowNodes
          items={[
            { id: 'runtime', text: lines(t.runtime), style: logicFigureNodeStyle.secondary },
            { id: 'resolveCtx', text: lines(t.resolveCtx) },
            { id: 'resolve', text: lines(t.resolve) },
            { id: 'compileCtx', text: lines(t.compileCtx), style: logicFigureNodeStyle.importantData },
            { id: 'layout', text: lines(t.layout), style: logicFigureNodeStyle.important },
            { id: 'emit', text: lines(t.emit), style: logicFigureNodeStyle.important },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'runtime', target: 'resolveCtx', label: t.project },
          { source: 'resolveCtx', target: 'resolve' },
          {
            source: 'runtime',
            target: 'compileCtx',
            label: { text: t.project, position: 0.72 },
            routing: { kind: '|-' },
          },
          { source: 'resolve', target: 'layout', label: t.canon },
          { source: 'compileCtx', target: 'layout', label: 'Omit' },
          { source: 'layout', target: 'emit', label: t.layoutOverall },
          {
            source: 'compileCtx',
            target: 'emit',
            label: { text: 'Pick', position: 0.72 },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ContextNarrowing;
