import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { pathSchedulingI18n } from './path-scheduling.i18n';

/** 调度图的显示语言 */
export type PathSchedulingProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示路径占位、几何登记、原位回填与整图收尾的执行顺序 */
const PathScheduling: FC<PathSchedulingProps> = props => {
  const { lang = 'zh' } = props;
  const t = pathSchedulingI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="path-scheduling" kind="linear" direction="right" gap={20} align="center">
        <FlowNodes items={[{ id: 'visit', text: lines(t.visit) }]} />

        <FlowGroup
          id="pass-group"
          caption={{
            side: 'top',
            title: { text: t.passGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="pass-steps" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'queue', text: lines(t.queue), style: logicFigureNodeStyle.important },
                { id: 'nodes', text: lines(t.nodes) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowLayout
          id="fill-col"
          kind="linear"
          direction="down"
          gap={14}
          align="center"
          excludeFromBounds={['ns-stack']}
        >
          <FlowNodes
            items={[
              { id: 'fill', text: lines(t.fill), style: logicFigureNodeStyle.important },
              { id: 'ns-stack', text: lines(t.nsStack), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'scene', text: lines(t.scene) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'visit', target: 'pass-group' },
          { source: 'queue', target: 'nodes' },
          { source: 'pass-group', target: 'fill' },
          {
            source: { id: 'ns-stack', side: 'top' },
            target: { id: 'fill', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'fill', target: 'scene' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PathScheduling;
