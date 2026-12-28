import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { kernelOverviewI18n } from './kernel-overview.i18n';

/** 内核跨包协作总览图的显示语言 */
export type KernelOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示宿主适配层、Reconciler 与 Core 计算层、Scene 快照及 Render 层的跨包协作 */
const KernelOverview: FC<KernelOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = kernelOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="kernel-overview" kind="linear" direction="right" gap={22} align="center">
        <FlowNodes items={[{ id: 'host', text: lines(t.host) }]} />

        <FlowLayout
          id="compute-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['base']}
        >
          <FlowGroup
            id="compute-group"
            caption={{
              side: 'top',
              title: { text: t.computeGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="compute-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'reconciler', text: lines(t.reconciler), style: logicFigureNodeStyle.important },
                  { id: 'core', text: lines(t.core), style: logicFigureNodeStyle.important },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'base', text: lines(t.base), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'scene', text: lines(t.scene) }]} />

        <FlowNodes items={[{ id: 'render', text: lines(t.render), style: logicFigureNodeStyle.important }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'host', target: 'compute-group' },
          {
            source: { id: 'base', side: 'top' },
            target: { id: 'compute-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'compute-group', target: 'scene' },
          { source: 'scene', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default KernelOverview;
