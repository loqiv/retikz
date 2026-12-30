import { FlowNodes, FlowLayout, FlowEdges } from '@retikz/link-react/flow';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  logicFigureNodeStyle,
  logicFigureFlowProps,
  logicFigureEdgeStyle,
} from '@/modules/docs/components/logic-figure';

import { dataModelPipelineI18n } from './data-model-pipeline.i18n';

/** 数据模型流程图的语言参数 */
export type DataModelPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' as const },
];

/** 展示从外部数据经字段契约约束到规范化行与后续处理的主流程 */
const DataModelPipeline: FC<DataModelPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataModelPipelineI18n[lang];

  return (
    <PreviewFlowDiagram {...logicFigureFlowProps()} style={{ maxWidth: '100%', height: 'auto' }}>
      <FlowLayout id="data-model-pipeline" kind="linear" direction="right" align="center">
        <FlowNodes items={[{ id: 'rows', text: lines(t.rows) }]} />

        <FlowLayout
          id="canonical-col"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['contract']}
        >
          <FlowNodes
            items={[
              {
                id: 'contract',
                style: logicFigureNodeStyle.secondary,
                text: lines(t.contract),
              },
              {
                id: 'canonical',
                style: logicFigureNodeStyle.important,
                text: lines(t.canonical),
              },
            ]}
          />
        </FlowLayout>

        <FlowNodes items={[{ id: 'consumers', text: lines(t.consumers) }]} />
      </FlowLayout>

      <FlowEdges
        items={[
          { source: 'rows', target: 'canonical' },
          {
            source: { id: 'contract', side: 'bottom' },
            target: { id: 'canonical', side: 'top' },
            style: logicFigureEdgeStyle.secondary,
          },
          { source: 'canonical', target: 'consumers' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DataModelPipeline;
