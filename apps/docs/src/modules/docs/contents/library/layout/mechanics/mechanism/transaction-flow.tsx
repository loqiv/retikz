import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { transactionFlowI18n } from './transaction-flow.i18n';

/** 布局事务流程图的语言参数 */
export type TransactionFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示所有 Layout 容器共用的布局编译事务主链以及未选候选丢弃边界 */
const TransactionFlow: FC<TransactionFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = transactionFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="shared-transaction-flow" kind="linear" direction="right" align="center" gap={26}>
        <FlowNodes
          items={[
            { id: 'parse', text: lines(t.parse) },
            { id: 'probe', text: lines(t.probe) },
          ]}
        />

        <FlowLayout
          id="solve-col"
          kind="linear"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['unused']}
        >
          <FlowNodes
            items={[
              { id: 'solve', text: lines(t.solve) },
              { id: 'unused', text: lines(t.unused), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes
          items={[
            { id: 'replay', text: lines(t.replay), style: logicFigureNodeStyle.important },
            { id: 'publish', text: lines(t.publish) },
          ]}
        />
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'parse', target: 'probe' },
          { source: 'probe', target: 'solve' },
          { source: 'solve', target: 'unused', style: logicFigureEdgeStyle.secondary },
          { source: 'solve', target: 'replay' },
          { source: 'replay', target: 'publish' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default TransactionFlow;
