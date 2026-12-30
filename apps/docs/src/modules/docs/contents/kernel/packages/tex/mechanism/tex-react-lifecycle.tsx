import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { texReactLifecycleI18n } from './tex-react-lifecycle.i18n';

export type TexReactLifecycleProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 useLowerTex 的配置门控、模块级共享池挂接与 ready / error 双分支流转 */
const TexReactLifecycle: FC<TexReactLifecycleProps> = props => {
  const { lang = 'zh' } = props;
  const t = texReactLifecycleI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="react-lifecycle-flow" kind="linear" direction="right" gap={44} align="center">
        <FlowNodes items={[{ id: 'hook-start', text: lines(t.hookStart) }]} />

        <FlowLayout
          id="lookup-col"
          kind="linear"
          direction="down"
          gap={34}
          align="center"
          excludeFromBounds={['engine-pool']}
        >
          <FlowNodes
            items={[
              { id: 'hook-lookup', text: lines(t.lookup), style: logicFigureNodeStyle.important },
              { id: 'engine-pool', text: lines(t.poolEntry), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="outcome-col" kind="linear" direction="down" gap={22} align="start" itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'state-ready', text: lines(t.ready), style: logicFigureNodeStyle.important },
              { id: 'state-error', text: lines(t.error), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'hook-start', target: 'hook-lookup' },
          {
            source: { id: 'engine-pool', side: 'top' },
            target: { id: 'hook-lookup', side: 'bottom' },
            label: { text: t.edgeShared, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'hook-lookup', side: 'top' },
            target: { id: 'state-ready', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.edgeReady, position: 0.72, side: 'top' },
          },
          {
            source: { id: 'hook-lookup', side: 'right' },
            target: { id: 'state-error', side: 'left' },
            routing: { kind: 'orthogonal' },
            label: { text: t.edgeError, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TexReactLifecycle;
