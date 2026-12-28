import { FlowEdges, FlowLayout, FlowNodes } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureEdgeStyle,
  logicFigureFlowProps,
  logicFigureNodeStyle,
} from '@/modules/docs/components/logic-figure';

import { dataStatePipelineI18n } from './data-state-pipeline.i18n';

/** 数据四态流转图的语言参数 */
export type DataStatePipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示原始输入经规范视图、语义计划到最终执行结果的四态数据主链 */
const DataStatePipeline: FC<DataStatePipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataStatePipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="data-state-pipeline" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'raw', text: lines(t.raw) }]} />

        <FlowLayout id="col-view" kind="linear" direction="down" gap={24} align="center" excludeFromBounds={['format']}>
          <FlowNodes
            items={[
              { id: 'view', style: logicFigureNodeStyle.important, text: lines(t.view) },
              { id: 'format', style: logicFigureNodeStyle.secondary, text: lines(t.formatOrder) },
            ]}
          />
        </FlowLayout>

        <FlowLayout id="col-plan" kind="linear" direction="down" gap={24} align="center" excludeFromBounds={['defs']}>
          <FlowNodes
            items={[
              { id: 'plan', style: logicFigureNodeStyle.important, text: lines(t.plan) },
              { id: 'defs', style: logicFigureNodeStyle.secondary, text: lines(t.transformReg) },
            ]}
          />
        </FlowLayout>

        <FlowLayout
          id="col-result"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['engine']}
        >
          <FlowNodes
            items={[
              { id: 'result', style: logicFigureNodeStyle.important, text: lines(t.result) },
              { id: 'engine', style: logicFigureNodeStyle.secondary, text: lines(t.engine) },
            ]}
          />
        </FlowLayout>
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'raw', target: 'view' },
          { source: 'view', target: 'plan' },
          { source: 'plan', target: 'result' },
          {
            source: { id: 'format', side: 'top' },
            target: { id: 'view', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'defs', side: 'top' },
            target: { id: 'plan', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
          {
            source: { id: 'engine', side: 'top' },
            target: { id: 'result', side: 'bottom' },
            style: logicFigureEdgeStyle.secondary,
          },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DataStatePipeline;
