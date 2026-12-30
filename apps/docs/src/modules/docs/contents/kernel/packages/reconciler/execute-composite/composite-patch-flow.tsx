import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositePatchFlowI18n } from './composite-patch-flow.i18n';

/** patches 顺序修补流程图的显示语言 */
export type CompositePatchFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示复合组件 patches 资格检查、按序定位与修补、失败整批中止及后续常规依赖检查流程 */
const CompositePatchFlow: FC<CompositePatchFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositePatchFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composite-patch-flow" kind="linear" direction="right" gap={22} align="center">
        <FlowNodes items={[{ id: 'guard', text: lines(t.guard) }]} />

        <FlowLayout
          id="patch-apply-col"
          kind="linear"
          direction="down"
          gap={28}
          align="center"
          excludeFromBounds={['abort']}
        >
          <FlowGroup
            id="apply-group"
            caption={{
              side: 'top',
              title: { text: t.applyGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="apply-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'locate', text: lines(t.locate), style: logicFigureNodeStyle.important },
                  { id: 'mutate', text: lines(t.mutate) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'abort', text: lines(t.abort), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'recheck', text: lines(t.recheck), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'guard', target: 'apply-group' },
          { source: 'locate', target: 'mutate' },
          { source: 'apply-group', target: 'recheck' },
          {
            source: 'apply-group',
            target: 'abort',
            label: { text: t.abortLabel, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositePatchFlow;
