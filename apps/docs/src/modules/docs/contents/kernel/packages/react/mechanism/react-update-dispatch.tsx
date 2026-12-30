import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { reactUpdateDispatchI18n } from './react-update-dispatch.i18n';

export type ReactUpdateDispatchProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 Layout 客户端更新如何在重建会话、仅刷新目标、增量批次与全量替换之间分流 */
const ReactUpdateDispatch: FC<ReactUpdateDispatchProps> = props => {
  const { lang = 'zh' } = props;
  const t = reactUpdateDispatchI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="react-update-root" kind="linear" direction="right" gap={28} align="center">
        <FlowNodes items={[{ id: 'upd-trigger', text: lines(t.trigger) }]} />

        <FlowLayout
          id="upd-branch-col"
          kind="linear"
          direction="down"
          gap={22}
          align="center"
          excludeFromBounds={['upd-rebuild', 'upd-target']}
        >
          <FlowNodes
            items={[
              { id: 'upd-rebuild', text: lines(t.rebuild), style: logicFigureNodeStyle.secondary },
              { id: 'upd-batch', text: lines(t.batchDiff), style: logicFigureNodeStyle.important },
              { id: 'upd-target', text: lines(t.targetOnly), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="upd-exec-col" kind="linear" direction="down" gap={16} itemWidth="match-largest">
          <FlowNodes
            items={[
              { id: 'upd-inc', text: lines(t.incremental), style: logicFigureNodeStyle.important },
              { id: 'upd-replace', text: lines(t.fullReplace) },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'upd-commit', text: lines(t.commitOrKeep) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          {
            source: { id: 'upd-trigger', side: 'top' },
            target: { id: 'upd-rebuild', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.edgeHostChanged, position: 0.65, side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'upd-trigger',
            target: 'upd-batch',
            label: { text: t.edgeInputChanged, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'upd-trigger', side: 'bottom' },
            target: { id: 'upd-target', side: 'left' },
            routing: { kind: '|-' },
            label: { text: t.edgeConfigOnly, position: 0.65, side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'upd-batch', side: 'right' },
            target: { id: 'upd-inc', side: 'left' },
            routing: { kind: 'orthogonal' },
            label: { text: t.edgePatched, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'upd-batch', side: 'right' },
            target: { id: 'upd-replace', side: 'left' },
            routing: { kind: 'orthogonal' },
            label: { text: t.edgeFallback, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'upd-inc', side: 'right' },
            target: { id: 'upd-commit', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'upd-replace', side: 'right' },
            target: { id: 'upd-commit', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default ReactUpdateDispatch;
