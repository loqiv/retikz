import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { reconcilerOverviewI18n } from './reconciler-overview.i18n';

/** Reconciler 三层协作总览流程图的语言 */
export type ReconcilerOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Reconciler 执行层、Weave 增量层与 SceneReconciler 会话如何协作 Core 与输出目标 */
const ReconcilerOverview: FC<ReconcilerOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = reconcilerOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="reconciler-overview" kind="linear" direction="right" gap={22} align="center">
        <FlowNodes items={[{ id: 'ir', text: lines(t.ir), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="compute-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['core']}
        >
          <FlowGroup
            id="compute-group"
            caption={{
              side: 'top',
              title: { text: t.execGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="compute-lanes" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'exec', text: lines(t.exec) },
                  { id: 'weave', text: lines(t.weave) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'core', text: lines(t.core), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'session', text: lines(t.session), style: logicFigureNodeStyle.important }]} />

        <FlowLayout id="out-col" kind="linear" direction="down" gap={12} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'snapshot', text: lines(t.snapshot) },
              { id: 'target', text: lines(t.target), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'ir', target: 'compute-group' },
          {
            source: { id: 'compute-group', side: 'bottom' },
            target: { id: 'core', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'compute-group', target: 'session' },
          { source: 'session', target: 'snapshot', routing: { kind: '|-' } },
          { source: 'session', target: 'target', routing: { kind: '|-' }, style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ReconcilerOverview;
