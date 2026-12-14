import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import { BuiltinRelationRole } from '@retikz/graph';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  LogicFigureEntityKind,
  LogicFigureRelationKind,
  logicFigureGraphProps,
  logicFigureRelationKinds,
} from '@/modules/docs/components/logic-figure';

import { sharedSizingFlowI18n } from './shared-sizing-flow.i18n';

/** 单轴求解与有界分配流程图的语言参数 */
export type SharedSizingFlowProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示从容器单轴尺寸求解、扣除内边距到有界加权分配与剩余空间分布的衔接主链 */
const SharedSizingFlow: FC<SharedSizingFlowProps> = props => {
  const { lang = 'zh' } = props;
  const t = sharedSizingFlowI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="shared-sizing-flow" kind="linear" direction="right" align="center" gap={26}>
        <FlowEntities
          items={[
            { id: 'policy', role: 'activity', text: lines(t.policy) },
            { id: 'content', role: 'activity', text: lines(t.content) },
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
          <FlowEntities
            items={[
              { id: 'weighted', role: 'activity', kind: LogicFigureEntityKind.Important, text: lines(t.weighted) },
              {
                id: 'sum',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.sum),
              },
            ]}
          />
        </FlowLayout>

        <FlowEntities items={[{ id: 'space', role: 'activity', text: lines(t.space) }]} />
      </FlowLayout>

      <FlowRelations
        items={[
          { source: 'policy', target: 'content' },
          { source: 'content', target: 'weighted' },
          {
            source: 'sum',
            target: 'weighted',
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
            label: t.edgeSum,
          },
          { source: 'weighted', target: 'space', label: t.edgeResidual },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default SharedSizingFlow;
