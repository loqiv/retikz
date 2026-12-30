import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { metricsOverviewI18n } from './metrics-overview.i18n';

/** 文字度量跨包链路图的显示语言 */
export type MetricsOverviewProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示文本声明经三级测量回退、Core 布局锁定坐标后交由 Render 直接绘制的链路 */
const MetricsOverview: FC<MetricsOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const t = metricsOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="metrics-overview" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'input', text: lines(t.input) }]} />

        <FlowLayout
          id="measure-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['fallback-group']}
        >
          <FlowNodes items={[{ id: 'measurer', text: lines(t.measurer), style: logicFigureNodeStyle.important }]} />

          <FlowGroup
            id="fallback-group"
            caption={{
              side: 'top',
              title: { text: t.fallbackGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="fallback-items" kind="linear" direction="down" gap={8} itemWidth="match-largest">
              <FlowNodes
                items={[
                  { id: 'explicit', text: lines(t.explicit), style: logicFigureNodeStyle.secondary },
                  { id: 'canvas', text: lines(t.canvas), style: logicFigureNodeStyle.secondary },
                  { id: 'fallback', text: lines(t.fallback), style: logicFigureNodeStyle.secondary },
                ]}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>

        <FlowNodes items={[{ id: 'core', text: lines(t.core) }]} />

        <FlowNodes items={[{ id: 'scene', text: lines(t.scene), style: logicFigureNodeStyle.important }]} />

        <FlowNodes items={[{ id: 'render', text: lines(t.render) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'input', target: 'measurer' },
          {
            source: { id: 'fallback-group', side: 'top' },
            target: { id: 'measurer', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'measurer', target: 'core' },
          { source: 'core', target: 'scene' },
          { source: 'scene', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default MetricsOverview;
