import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { deferredWarmupFlowI18n } from './deferred-warmup-flow.i18n';

/** DeferredPreparation 4 ms 分片预热流程图的语言 */
export type DeferredWarmupFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 DeferredPreparation 从挂载入队、提交后 4 ms 分片预热到新发布取消的生命周期 */
const DeferredWarmupFlow: FC<DeferredWarmupFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = deferredWarmupFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="deferred-warmup-flow" kind="linear" direction="right" gap={46} align="center">
        <FlowNodes
          items={[
            { id: 'mount', text: lines(t.mount) },
            { id: 'commit', text: lines(t.commit) },
          ]}
        />

        <FlowLayout
          id="slice-col"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['cancel']}
        >
          <FlowNodes
            items={[
              { id: 'slice', text: lines(t.slice), style: logicFigureNodeStyle.important },
              { id: 'cancel', text: lines(t.cancel), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'done', text: lines(t.done) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: 'mount',
            target: 'commit',
            label: { text: t.enqueue, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: 'commit',
            target: 'slice',
            label: { text: t.start, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'slice', side: 'bottom' },
            target: { id: 'cancel', side: 'top' },
            label: { text: t.interrupt, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'slice',
            target: 'done',
            label: { text: t.finish, position: 'midway', side: 'center', interrupt: true },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DeferredWarmupFlow;
