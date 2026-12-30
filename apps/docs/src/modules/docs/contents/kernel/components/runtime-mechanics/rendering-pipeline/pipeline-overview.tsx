import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pipelineOverviewI18n } from './pipeline-overview.i18n';

/** 渲染链路总览图的显示语言 */
export type PipelineOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示从作者输入经规范化、Reconciler 与 Core 编译到 Render 输出的跨包主链 */
const PipelineOverview: FC<PipelineOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = pipelineOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="pipeline-overview" kind="linear" direction="right" gap={20} align="center">
        <FlowGroup
          id="input-group"
          caption={{
            side: 'top',
            title: { text: t.inputGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="input-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'react', text: lines(t.react) },
                { id: 'vanilla', text: lines(t.vanilla) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowNodes items={[{ id: 'normalize', text: lines(t.normalize), style: logicFigureNodeStyle.important }]} />

        <FlowLayout
          id="compute-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['config']}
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
                  { id: 'reconciler', text: lines(t.reconciler) },
                  { id: 'core', text: lines(t.core) },
                ]}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowNodes items={[{ id: 'config', text: lines(t.config), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'scene', text: lines(t.scene), style: logicFigureNodeStyle.important }]} />

        <FlowGroup
          id="render-group"
          caption={{
            side: 'top',
            title: { text: t.renderGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="render-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'draw', text: lines(t.draw) },
                { id: 'hydrate', text: lines(t.hydrate), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input-group', target: 'normalize' },
          { source: 'normalize', target: 'compute-group' },
          {
            source: { id: 'config', side: 'top' },
            target: { id: 'compute-group', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'compute-group', target: 'scene' },
          { source: 'scene', target: 'render-group' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PipelineOverview;
