import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureGraphProps } from '@/modules/docs/components/logic-figure';
import type { LogicFigureEntityKindValue } from '@/modules/docs/components/logic-figure';

/** 单条执行链中的单个阶段节点 */
export type TransformMechanismStage = Readonly<{
  title: string;
  detail: string;
  kind?: LogicFigureEntityKindValue;
}>;

/** 单条执行链的阶段配置 */
export type TransformMechanismFlowProps = Readonly<{
  stages: ReadonlyArray<TransformMechanismStage>;
  /** 阶段数量较多时可指定网格列数，按两行走廊正交折返 */
  columns?: number;
}>;

const stageLines = (stage: TransformMechanismStage) => [
  { text: stage.title, font: { size: 13 } },
  { text: stage.detail, font: { size: 11 }, fill: 'gray' },
];

/** 复用 Flow 自动排列单条线性执行链 */
export const TransformMechanismFlow: FC<TransformMechanismFlowProps> = props => {
  const { stages, columns } = props;
  const items = stages.map((stage, index) => ({
    id: `stage-${index}`,
    role: 'activity' as const,
    text: stageLines(stage),
    ...(stage.kind ? { kind: stage.kind } : {}),
  }));
  const relations = stages.slice(1).map((_, index) => ({
    source: `stage-${index}`,
    target: `stage-${index + 1}`,
    ...(columns ? { routing: { kind: 'orthogonal' as const } } : {}),
  }));

  const placements = columns
    ? Array.from({ length: Math.ceil(items.length / columns) }, (_row, row) =>
        Array.from({ length: columns }, (_col, col) => items[row * columns + col]?.id ?? null),
      )
    : undefined;

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      {...(columns ? { layout: { direction: 'down' } } : {})}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      {placements ? (
        <FlowLayout
          id="pipeline"
          kind="grid"
          gap={{ row: 24, column: 20 }}
          placements={placements}
          itemWidth="match-largest"
        >
          <FlowEntities items={items} />
        </FlowLayout>
      ) : (
        <FlowLayout id="pipeline" kind="linear" direction="right" align="center" gap={20}>
          <FlowEntities items={items} />
        </FlowLayout>
      )}
      <FlowRelations items={relations} />
    </PreviewFlowDiagram>
  );
};
