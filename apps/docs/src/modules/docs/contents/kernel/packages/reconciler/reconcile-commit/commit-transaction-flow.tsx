import { FlowNodes, FlowGroup, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { commitTransactionFlowI18n } from './commit-transaction-flow.i18n';

/** 两阶段原子提交流程图的语言 */
export type CommitTransactionFlowProps = { lang?: Lang };

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示 publish 内部 prepare、双边 commit、finish 与失败回滚/Broken 的完整原子事务路径 */
const CommitTransactionFlow: FC<CommitTransactionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = commitTransactionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="commit-transaction-flow" kind="linear" direction="down" gap={18} align="center">
        <FlowLayout id="happy-path" kind="linear" direction="right" gap={18} align="center">
          <FlowNodes
            items={[
              { id: 'prepare', text: lines(t.prepare) },
              { id: 'commit', text: lines(t.commit), style: logicFigureNodeStyle.important },
              { id: 'finalize', text: lines(t.finalize), style: logicFigureNodeStyle.important },
              { id: 'cleanup', text: lines(t.cleanup) },
            ]}
          />
        </FlowLayout>

        <FlowGroup
          id="fail-group"
          caption={{
            side: 'bottom',
            title: { text: t.failGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
          }}
          border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
          padding={{ top: 10, right: 12, bottom: 8, left: 12 }}
          cornerRadius={6}
        >
          <FlowLayout id="fail-steps" kind="linear" direction="right" gap={18} align="center">
            <FlowNodes
              items={[
                { id: 'rollback', text: lines(t.rollback), style: logicFigureNodeStyle.secondary },
                { id: 'broken', text: lines(t.broken), style: logicFigureNodeStyle.secondary },
              ]}
            />
          </FlowLayout>
        </FlowGroup>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'prepare', target: 'commit' },
          { source: 'commit', target: 'finalize' },
          { source: 'finalize', target: 'cleanup' },
          {
            source: { id: 'prepare', side: 'bottom' },
            target: { id: 'rollback', side: 'left' },
            routing: { kind: '|-' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'commit', side: 'bottom' },
            target: { id: 'rollback', side: 'top' },
            routing: { kind: 'orthogonal' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'rollback', target: 'broken', style: logicFigureEdgeStyle.secondary },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default CommitTransactionFlow;
