import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureFlowProps, logicFigureNodeStyle } from '@/modules/docs/components/logic-figure';

import { transformPreflightI18n } from './transform-preflight.i18n';

/** 实现预检对照图的语言参数 */
export type TransformPreflightProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 对照实现齐备与缺失时整链预检的放行与早停结果 */
const TransformPreflight: FC<TransformPreflightProps> = props => {
  const { lang = 'zh' } = props;
  const rows = transformPreflightI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="comparison" kind="linear" direction="down" gap={14} containerWidth="match-largest">
        {rows.map((stages, row) => (
          <FlowLayout key={row} id={`case-${row}`} kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowNodes
              items={stages.map((pair, index) => ({
                id: `case-${row}-${index}`,
                ...(index === stages.length - 1
                  ? { style: row === 0 ? logicFigureNodeStyle.success : logicFigureNodeStyle.error }
                  : {}),
                text: lines(pair),
              }))}
            />
          </FlowLayout>
        ))}
      </FlowLayout>
      <FlowEdges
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

export default TransformPreflight;
