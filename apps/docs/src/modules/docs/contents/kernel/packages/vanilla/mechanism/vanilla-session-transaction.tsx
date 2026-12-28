import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { vanillaSessionTransactionI18n } from './vanilla-session-transaction.i18n';

export type VanillaSessionTransactionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 SceneRuntime 与 SceneView 的两阶段提交、失败回滚、订阅者异常隔离及宿主后置同步 */
const VanillaSessionTransaction: FC<VanillaSessionTransactionProps> = props => {
  const { lang = 'zh' } = props;
  const t = vanillaSessionTransactionI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureFlowProps()}
      layout={{ direction: 'down' }}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="session-tx-root" kind="linear" direction="right" align="start" gap={24}>
        <FlowNodes items={[{ id: 'tx-mutate', text: lines(t.mutate) }]} />
        <FlowLayout
          id="session-tx-grid"
          kind="grid"
          gap={{ row: 44, column: 24 }}
          placements={[
            ['tx-prepare', 'tx-publish', 'tx-host'],
            ['tx-rollback', 'tx-diagnostics', null],
          ]}
        >
          <FlowNodes
            items={[
              { id: 'tx-prepare', text: lines(t.prepare), style: logicFigureNodeStyle.important },
              { id: 'tx-publish', text: lines(t.publish), style: logicFigureNodeStyle.important },
              { id: 'tx-host', text: lines(t.hostSync) },
              { id: 'tx-rollback', text: lines(t.rollback), style: logicFigureNodeStyle.secondary },
              { id: 'tx-diagnostics', text: lines(t.diagnostics), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'tx-mutate', target: 'tx-prepare' },
          {
            source: 'tx-prepare',
            target: 'tx-publish',
            label: { text: t.edgeSuccess, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: 'tx-publish',
            target: 'tx-host',
            label: { text: t.edgeHostSync, position: 'midway', side: 'center', interrupt: true },
          },
          {
            source: { id: 'tx-prepare', side: 'bottom' },
            target: { id: 'tx-rollback', side: 'top' },
            label: { text: t.edgeFailure, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'tx-publish', side: 'bottom' },
            target: { id: 'tx-diagnostics', side: 'top' },
            label: { text: t.edgeSubError, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: 'tx-rollback',
            target: 'tx-diagnostics',
            label: { text: t.edgeLogError, position: 'midway', side: 'center', interrupt: true },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default VanillaSessionTransaction;
