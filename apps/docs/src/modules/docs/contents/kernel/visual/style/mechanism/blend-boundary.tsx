import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { blendBoundaryI18n } from './blend-boundary.i18n';

/** 混合边界对照流程图的语言参数 */
export type BlendBoundaryProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 对照当前逐图元合成与离屏隔离组合成的边界差异 */
const BlendBoundary: FC<BlendBoundaryProps> = props => {
  const { lang = 'zh' } = props;
  const t = blendBoundaryI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="blend-boundary-rows" kind="linear" direction="down" gap={20} containerWidth="match-largest">
        <FlowGroup id="current-group" caption={{ title: { text: t.currentGroup }, side: 'top' }}>
          <FlowLayout id="current-row" kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowNodes
              items={[
                { id: 'a', text: lines(t.a), style: logicFigureNodeStyle.important },
                { id: 'b', text: lines(t.b) },
              ]}
            />
          </FlowLayout>
        </FlowGroup>

        <FlowGroup id="isolated-group" caption={{ title: { text: t.isolatedGroup }, side: 'top' }}>
          <FlowLayout id="isolated-row" kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowNodes
              items={[
                { id: 'buffer', text: lines(t.buffer), style: logicFigureNodeStyle.secondary },
                { id: 'group', text: lines(t.group), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'a', target: 'b' },
          { source: 'buffer', target: 'group', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default BlendBoundary;
