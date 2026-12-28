import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureFlowProps,
  logicFigureNodeStyle,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { allocationFigureI18n } from './allocation-figure.i18n';

/** GridLayout 物理 x→y 求解流程图的语言参数 */
export type AllocationFigureProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示列宽冻结后再按列宽重测行高并求解行轨道的单向 x→y 求解流 */
const AllocationFigure: FC<AllocationFigureProps> = props => {
  const { lang = 'zh' } = props;
  const t = allocationFigureI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout kind="linear" id="grid-axis-order" direction="right" align="center">
        <FlowNodes items={[{ id: 'measure-x', text: lines(t.measureX) }]} />

        <FlowLayout
          kind="linear"
          id="columns-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['columns-input']}
        >
          <FlowNodes
            items={[
              { id: 'freeze-columns', text: lines(t.freezeColumns), style: logicFigureNodeStyle.important },
              { id: 'columns-input', text: lines(t.columnsInput), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'remeasure-y', text: lines(t.remeasureY) }]} />

        <FlowLayout
          kind="linear"
          id="rows-col"
          direction="down"
          gap={18}
          align="center"
          excludeFromBounds={['rows-input']}
        >
          <FlowNodes
            items={[
              { id: 'solve-rows', text: lines(t.solveRows) },
              { id: 'rows-input', text: lines(t.rowsInput), style: logicFigureNodeStyle.secondary },
            ]}
          />
        </FlowLayout>
      </FlowLayout>
      <FlowEdges
        items={[
          { source: 'measure-x', target: 'freeze-columns' },
          { source: 'freeze-columns', target: 'remeasure-y' },
          { source: 'remeasure-y', target: 'solve-rows' },
          {
            source: { id: 'columns-input', side: 'top' },
            target: { id: 'freeze-columns', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'rows-input', side: 'top' },
            target: { id: 'solve-rows', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default AllocationFigure;
