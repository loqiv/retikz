import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { pointOrientationFlowI18n } from './point-orientation-flow.i18n';

/** 方向对齐流程图语言 */
export type PointOrientationFlowProps = { lang?: Lang };

/** 坐标系方向查询到节点旋转的解析主线 */
const PointOrientationFlow: FC<PointOrientationFlowProps> = props => {
  const { lang = 'zh' } = props;
  const text = pointOrientationFlowI18n[lang];
  const label = (value: string) =>
    value.split('\n').map((line, index) => ({
      text: line,
      font: { size: index === 0 ? 14 : 12 },
      ...(index === 0 ? {} : { fill: 'gray' as const }),
    }));

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="point-orientation" kind="linear" direction="down" containerWidth="match-largest">
        <FlowLayout id="prepare" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'input', text: label(text.input) },
              { id: 'channels', text: label(text.channels) },
              { id: 'position', text: label(text.position) },
            ]}
          />
        </FlowLayout>
        <FlowLayout id="draw" kind="linear" direction="right" itemWidth="fill">
          <FlowNodes
            items={[
              { id: 'node', text: label(text.node), style: logicFigureNodeStyle.important },
              { id: 'scene', text: label(text.scene) },
              { id: 'render', text: label(text.render) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'input', target: 'channels' },
          { source: 'channels', target: 'position' },
          { source: 'position', target: 'node', routing: { kind: 'orthogonal' } },
          { source: 'node', target: 'scene' },
          { source: 'scene', target: 'render' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default PointOrientationFlow;
