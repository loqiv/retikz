import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import { logicFigureNodeStyle, logicFigureFlowProps } from '@/modules/docs/components/logic-figure';

import { computationModesI18n } from './computation-modes.i18n';

/** 执行模式对照图语言参数 */
export type ComputationModesProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 对比同一变换链在三种执行模式下的计算位置与预检结果 */
const ComputationModes: FC<ComputationModesProps> = props => {
  const { lang = 'zh' } = props;
  const rows = computationModesI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="comparison" kind="linear" direction="down" gap={14} containerWidth="match-largest">
        {rows.map((stages, row) => (
          <FlowLayout key={row} id={`case-${row}`} kind="linear" direction="right" align="center" itemWidth="fill">
            <FlowNodes
              items={stages.map((pair, index) => ({
                id: `case-${row}-${index}`,
                ...(index === 0 ? { style: logicFigureNodeStyle.secondary } : {}),
                ...(row === 2 && index === 2 ? { style: logicFigureNodeStyle.important } : {}),
                ...(index === stages.length - 1
                  ? { style: row === 1 ? logicFigureNodeStyle.error : logicFigureNodeStyle.success }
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

export default ComputationModes;
