import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositeFlowI18n } from './composite-flow.i18n';

/** Composite 三态数据结构转换、注册表与双向协作上下文图的语言 */
export type CompositeFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 IRComposite → CompositeResolution → prepare / layout / compose → 阶段产出的横向主链与上下游依赖 */
const CompositeFlow: FC<CompositeFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositeFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'ir', text: lines(t.ir), style: logicFigureNodeStyle.important }]} />
        <FlowLayout
          id="resolve-column"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['registry']}
        >
          <FlowNodes items={[{ id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="resolve-group"
            caption={{
              side: 'top',
              title: { text: t.groupCaption, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="resolve-steps" kind="linear" direction="down" gap={12} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'bind', text: lines(t.bind) },
                  { id: 'resolve', text: lines(t.resolve) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>
        <FlowNodes items={[{ id: 'resolution', text: lines(t.resolution), style: logicFigureNodeStyle.important }]} />
        <FlowLayout
          id="compile-column"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['ctx']}
        >
          <FlowNodes items={[{ id: 'ctx', text: lines(t.ctx), style: logicFigureNodeStyle.secondary }]} />
          <FlowGroup
            id="compile-group"
            caption={{
              side: 'top',
              title: { text: t.compileCaption, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="compile-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'prepare', text: lines(t.prepare) },
                  { id: 'layout', text: lines(t.layout) },
                  { id: 'compose', text: lines(t.compose) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>
        <FlowNodes items={[{ id: 'result', text: lines(t.result), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'ir', target: 'resolve-group' },
          {
            source: { id: 'registry', side: 'bottom' },
            target: { id: 'resolve-group', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'bind', target: 'resolve' },
          { source: 'resolve-group', target: 'resolution' },
          { source: 'resolution', target: 'compile-group' },
          {
            source: { id: 'ctx', side: 'bottom' },
            target: { id: 'compile-group', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'prepare', target: 'layout' },
          { source: 'layout', target: 'compose' },
          { source: 'compile-group', target: 'result' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositeFlow;
