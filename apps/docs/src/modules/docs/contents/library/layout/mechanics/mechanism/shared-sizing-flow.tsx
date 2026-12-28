import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { sharedSizingFlowI18n } from './shared-sizing-flow.i18n';

/** 单轴求解与有界分配流程图的语言参数 */
export type SharedSizingFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示从容器单轴尺寸求解、扣除内边距到有界加权分配与剩余空间分布的衔接主链 */
const SharedSizingFlow: FC<SharedSizingFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = sharedSizingFlowI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="shared-sizing-flow" kind="linear" direction="right" align="center" gap={26}>
        <FlowNodes
          items={[
            { id: 'policy', text: lines(t.policy) },
            { id: 'content', text: lines(t.content) },
          ]}
        />

        <FlowLayout
          id="weighted-col"
          kind="linear"
          direction="down"
          gap={20}
          align="center"
          excludeFromBounds={['sum']}
        >
          <FlowNodes
            items={[
              { id: 'weighted', text: lines(t.weighted), style: logicFigureNodeStyle.important },
              { id: 'sum', text: lines(t.sum), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'space', text: lines(t.space) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'policy', target: 'content' },
          { source: 'content', target: 'weighted' },
          { source: 'sum', target: 'weighted', label: t.edgeSum, style: logicFigureEdgeStyle.secondary },
          { source: 'weighted', target: 'space', label: t.edgeResidual },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SharedSizingFlow;
