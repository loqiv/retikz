import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { LogicFigureEntityKind, logicFigureGraphProps } from '@/modules/docs/components/logic-figure';

import { statisticsOverviewI18n } from './statistics-overview.i18n';

/** 算子分工总览图语言参数 */
export type StatisticsOverviewProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 对照归约字段、选择记录与拟合模型的三条独立算子链路 */
const StatisticsOverview: FC<StatisticsOverviewProps> = props => {
  const { lang = 'zh' } = props;
  const { input, output, branches } = statisticsOverviewI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureGraphProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="comparison" kind="linear" direction="right" align="center" gap={28}>
        <FlowEntities items={[{ id: 'input', role: 'activity', text: lines(input) }]} />

        <FlowLayout id="branches" kind="linear" direction="down" gap={12} containerWidth="match-largest">
          {branches.map((stages, row) => (
            <FlowLayout key={row} id={`case-${row}`} kind="linear" direction="right" align="center" itemWidth="fill">
              <FlowEntities
                items={stages.map((label, index) => ({
                  id: `case-${row}-${index}`,
                  role: 'activity' as const,
                  ...(index === 0 ? { kind: LogicFigureEntityKind.Important } : {}),
                  text: lines(label),
                }))}
              />
            </FlowLayout>
          ))}
        </FlowLayout>

        <FlowEntities items={[{ id: 'output', role: 'activity', text: lines(output) }]} />
      </FlowLayout>

      <FlowRelations
        items={branches.flatMap((_, row) => [
          {
            source: { id: 'input', side: 'right', overlap: 'separate' },
            target: { id: `case-${row}-0`, side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          { source: `case-${row}-0`, target: `case-${row}-1` },
          {
            source: { id: `case-${row}-1`, side: 'right' },
            target: { id: 'output', side: 'left', overlap: 'separate' },
            routing: { kind: 'orthogonal' },
          },
        ])}
      />
    </PreviewFlowDiagram>
  );
};

export default StatisticsOverview;
