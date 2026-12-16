import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureGraphProps } from '@/modules/docs/components/logic-figure';

import { transformResultI18n } from './transform-result.i18n';

/** 结果校验对照图的语言参数 */
export type TransformResultProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 对照阶段输出符合与违背预期模型时的继续与终止结果 */
const TransformResult: FC<TransformResultProps> = props => {
  const { lang = 'zh' } = props;
  const rows = transformResultI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureGraphProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="comparison" kind="linear" direction="down" gap={14} containerWidth="match-largest">
        {rows.map((stages, row) => (
          <FlowLayout key={row} id={`case-${row}`} kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowEntities
              items={stages.map((pair, index) => ({
                id: `case-${row}-${index}`,
                role: 'activity' as const,
                ...(index === stages.length - 1
                  ? { status: row === 0 ? ('success' as const) : ('error' as const) }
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

export default TransformResult;
