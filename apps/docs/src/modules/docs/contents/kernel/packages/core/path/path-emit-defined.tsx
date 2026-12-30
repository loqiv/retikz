import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathEmitDefinedI18n } from './path-emit-defined.i18n';

/** emitDefinedPath 流程图的语言 */
export type PathEmitDefinedProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 emitDefinedPath 的受控宿主派生、内置/自定义定义执行、资源白名单校验与快照输出 */
const PathEmitDefined: FC<PathEmitDefinedProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathEmitDefinedI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-emit-defined" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowNodes items={[{ id: 'ctx', text: lines(t.ctx) }]} />

        <FlowGroup
          id="compile-group"
          caption={{
            side: 'top',
            title: { text: t.compileGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="compile-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'builtin', text: lines(t.builtin), style: logicFigureNodeStyle.important },
                { id: 'custom', text: lines(t.custom) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout
          id="snapshot-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['null-case']}
        >
          <FlowNodes
            items={[
              { id: 'snapshot', text: lines(t.snapshot), style: logicFigureNodeStyle.important },
              { id: 'null-case', text: lines(t.nullCase), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'output', text: lines(t.output), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'ctx' },
          { source: 'ctx', target: 'compile-group' },
          { source: 'compile-group', target: 'snapshot' },
          {
            source: { id: 'null-case', side: 'top' },
            target: { id: 'snapshot', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'snapshot', target: 'output' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathEmitDefined;
