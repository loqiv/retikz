import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { weaveReuseFlowI18n } from './weave-reuse-flow.i18n';

/** Weave 三层复用漏斗流程图的语言 */
export type WeaveReuseFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 input/resolve 上下文比对、canon/引用整体短路与 Prepared* 局部切片三级复用漏斗 */
const WeaveReuseFlow: FC<WeaveReuseFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = weaveReuseFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="weave-reuse-flow" kind="linear" direction="right" gap={18} align="center">
        <FlowNodes items={[{ id: 'entry', text: lines(t.entry) }]} />

        <FlowLayout
          id="layer1-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['resolve']}
        >
          <FlowNodes
            items={[
              { id: 'resolve', text: lines(t.resolve) },
              { id: 'layer1', text: lines(t.layer1), style: logicFigureNodeStyle.important },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="layer2-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['full-reuse']}
        >
          <FlowNodes
            items={[
              { id: 'layer2', text: lines(t.layer2), style: logicFigureNodeStyle.important },
              { id: 'full-reuse', text: lines(t.fullReuse), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'layer3', text: lines(t.layer3), style: logicFigureNodeStyle.important },
            { id: 'compile', text: lines(t.compile) },
          ]}
        />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'entry', target: 'layer1' },
          { source: 'layer1', target: 'layer2', style: logicFigureEdgeStyle.secondary },
          { source: { id: 'layer1', side: 'top' }, target: { id: 'resolve', side: 'bottom' } },
          {
            source: { id: 'resolve', side: 'right' },
            target: { id: 'layer2', side: 'top' },
            routing: { kind: '-|' },
          },
          {
            source: { id: 'layer2', side: 'bottom' },
            target: { id: 'full-reuse', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'layer2', target: 'layer3' },
          { source: 'layer3', target: 'compile' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default WeaveReuseFlow;
