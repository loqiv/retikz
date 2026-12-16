import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { LogicFigureEntityKind, logicFigureGraphProps } from '@/modules/docs/components/logic-figure';

import { computationModesI18n } from './computation-modes.i18n';

/** 执行模式对照图语言参数 */
export type ComputationModesProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 对比同一变换链在三种执行模式下的计算位置与预检结果 */
const ComputationModes: FC<ComputationModesProps> = props => {
  const { lang = 'zh' } = props;
  const rows = computationModesI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureGraphProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="comparison" kind="linear" direction="down" gap={14} containerWidth="match-largest">
        {rows.map((stages, row) => (
          <FlowLayout key={row} id={`case-${row}`} kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowEntities
              items={stages.map((pair, index) => ({
                id: `case-${row}-${index}`,
                role: 'activity' as const,
                ...(index === 0 ? { kind: LogicFigureEntityKind.Secondary } : {}),
                ...(row === 2 && index === 2 ? { kind: LogicFigureEntityKind.Important } : {}),
                ...(index === stages.length - 1
                  ? { status: row === 1 ? ('error' as const) : ('success' as const) }
                  : {}),
                text: lines(pair),
              }))}
            />
          </FlowLayout>
        ))}
      </FlowLayout>
      <FlowRelations
        items={rows.flatMap((stages, row) =>
          stages.slice(1).map((_, index) => ({
            source: `case-${row}-${index}`,
            target: `case-${row}-${index + 1}`,
          })),
        )}
      />
    </PreviewFlowDiagram>
  );
};

export default ComputationModes;
