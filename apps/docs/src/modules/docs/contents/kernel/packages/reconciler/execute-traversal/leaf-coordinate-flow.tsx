import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { leafCoordinateFlowI18n } from './leaf-coordinate-flow.i18n';

/** Coordinate 叶子组装流程图的显示语言 */
export type LeafCoordinateFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Coordinate 从读取 runtime 计算局部坐标、投影全局点到回填名称帧与几何通道的轻量流程 */
const LeafCoordinateFlow: FC<LeafCoordinateFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = leafCoordinateFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="leaf-coordinate-flow" kind="linear" direction="right" gap={20} align="center">
        <FlowLayout
          id="coord-resolve-col"
          kind="linear"
          direction="down"
          gap={16}
          align="center"
          excludeFromBounds={['coord-rt']}
        >
          <FlowNodes items={[{ id: 'resolve', text: lines(t.resolve) }]} />
          <FlowNodes items={[{ id: 'coord-rt', text: lines(t.rtRead), style: logicFigureNodeStyle.secondary }]} />
        </FlowLayout>

        <FlowNodes items={[{ id: 'project', text: lines(t.project), style: logicFigureNodeStyle.important }]} />

        <FlowGroup
          id="coord-assemble-group"
          caption={{
            side: 'top',
            title: { text: t.assembleGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="coord-assemble-items" kind="linear" direction="down" gap={10} itemWidth="match-largest">
            <FlowNodes
              items={[
                { id: 'write-ns', text: lines(t.writeNs), style: logicFigureNodeStyle.important },
                { id: 'write-geo', text: lines(t.writeGeo) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'resolve', target: 'project' },
          { source: 'project', target: 'coord-assemble-group' },
          { source: 'coord-rt', target: 'resolve', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default LeafCoordinateFlow;
