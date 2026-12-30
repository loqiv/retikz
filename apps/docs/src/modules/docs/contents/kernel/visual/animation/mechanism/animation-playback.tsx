import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { animationPlaybackI18n } from './animation-playback.i18n';

/** 原理图的语言参数 */
export type AnimationPlaybackProps = { lang?: Lang };

/** 展示本节的实际数据依赖与处理分支 */
const AnimationPlayback: FC<AnimationPlaybackProps> = props => {
  const { lang = 'zh' } = props;
  const labels = animationPlaybackI18n[lang];
  const text = (index: number) =>
    labels[index].map((line, row) => ({
      text: line,
      ...(row === 0 ? {} : { fill: 'gray' as const, font: { size: 12 } }),
    }));

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      defaultFlow={{ node: { style: { font: { size: 14 } } } }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="playback-layout" kind="linear" direction="down">
        <FlowNodes items={[{ id: 'tracks', text: text(0) }]} />
        <FlowLayout id="paths-layout" kind="linear" direction="right" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'css', text: text(1) },
              { id: 'waapi', text: text(2) },
              { id: 'canvas', text: text(3) },
              { id: 'snapshot', text: text(4) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'tracks', target: 'css' },
          { source: 'tracks', target: 'waapi' },
          { source: 'tracks', target: 'canvas' },
          { source: 'tracks', target: 'snapshot' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};
export default AnimationPlayback;
