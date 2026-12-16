import { FlowEntities, FlowGroup, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { LogicFigureEntityKind, logicFigureGraphProps } from '@/modules/docs/components/logic-figure';

import { statisticsExecutionI18n } from './statistics-execution.i18n';

/** 算子调用链流程图的语言参数 */
export type StatisticsExecutionProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示同步分组宿主下 summarize 与 select 两条独立分支的源码调用链 */
const StatisticsExecution: FC<StatisticsExecutionProps> = props => {
  const { lang = 'zh' } = props;
  const t = statisticsExecutionI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureGraphProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="statistics-execution" kind="linear" direction="right" align="center" gap={24}>
        <FlowEntities items={[{ id: 'group', role: 'activity', text: lines(t.group) }]} />

        <FlowLayout id="branches" kind="linear" direction="down" gap={16} containerWidth="match-largest">
          <FlowGroup
            id="reducer-branch"
            caption={{
              side: 'top',
              title: { text: t.reducerGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="reducer-flow" kind="linear" direction="right" align="center" gap={16} itemWidth="fill">
              <FlowEntities
                items={t.reducerStages.map((pair, index) => ({
                  id: `reducer-${index}`,
                  role: 'activity' as const,
                  ...(index === 2 ? { kind: LogicFigureEntityKind.Important } : {}),
                  text: lines(pair),
                }))}
              />
            </FlowLayout>
          </FlowGroup>

          <FlowGroup
            id="selector-branch"
            caption={{
              side: 'top',
              title: { text: t.selectorGroup, textColor: 'gray', font: { size: 12, weight: 'normal' } },
            }}
            border={{ stroke: 'lightgray', dashPattern: [4, 3] }}
            padding={{ top: 8, right: 12, bottom: 10, left: 12 }}
            cornerRadius={6}
          >
            <FlowLayout id="selector-flow" kind="linear" direction="right" align="center" gap={16} itemWidth="fill">
              <FlowEntities
                items={t.selectorStages.map((pair, index) => ({
                  id: `selector-${index}`,
                  role: 'activity' as const,
                  ...(index === 2 ? { kind: LogicFigureEntityKind.Important } : {}),
                  text: lines(pair),
                }))}
              />
            </FlowLayout>
          </FlowGroup>
        </FlowLayout>
      </FlowLayout>

      <FlowRelations
        items={[
          {
            source: { id: 'group', side: 'right', overlap: 'separate' },
            target: { id: 'reducer-branch', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          {
            source: { id: 'group', side: 'right', overlap: 'separate' },
            target: { id: 'selector-branch', side: 'left' },
            routing: { kind: 'orthogonal' },
          },
          ...t.reducerStages.slice(1).map((_, index) => ({
            source: `reducer-${index}`,
            target: `reducer-${index + 1}`,
          })),
          ...t.selectorStages.slice(1).map((_, index) => ({
            source: `selector-${index}`,
            target: `selector-${index + 1}`,
          })),
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default StatisticsExecution;
