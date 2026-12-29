import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { compositionOverviewI18n } from './composition-overview.i18n';

/** 三层组合汇聚流程图的显示语言 */
export type CompositionOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 JSX 封装、Sugar 语法糖与 Tier 2 Composite 如何汇入 Reconciler 与 Core 编译管线 */
const CompositionOverview: FC<CompositionOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = compositionOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="composition-overview" kind="linear" direction="right" gap={22} align="center">
        <FlowGroup
          id="levels-group"
          caption={{
            side: 'top',
            title: { text: t.levelsGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="levels" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'jsx', text: lines(t.jsx) },
                { id: 'sugar', text: lines(t.sugar) },
                { id: 'composite', text: lines(t.composite), style: logicFigureNodeStyle.important },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout
          id="reconciler-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['registry']}
        >
          <FlowNodes items={[{ id: 'reconciler', text: lines(t.reconciler), style: logicFigureNodeStyle.important }]} />
          <FlowNodes items={[{ id: 'registry', text: lines(t.registry), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'core', text: lines(t.core) }]} />

        <FlowNodes items={[{ id: 'scene', text: lines(t.scene) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'levels-group', target: 'reconciler' },
          {
            source: { id: 'registry', side: 'top' },
            target: { id: 'reconciler', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'reconciler', target: 'core' },
          { source: 'core', target: 'scene' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CompositionOverview;
