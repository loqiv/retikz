import { FlowEntities, FlowLayout, FlowRelations } from '@retikz/diagram-react/flow';
import { BuiltinRelationRole } from '@retikz/graph';
import type { FC } from 'react';

import type { Lang } from '@/i18n';
import { PreviewFlowDiagram } from '@/modules/docs/components/component-preview/theme';
import {
  LogicFigureEntityKind,
  LogicFigureRelationKind,
  logicFigureGraphProps,
  logicFigureRelationKinds,
} from '@/modules/docs/components/logic-figure';

import { dataModelPipelineI18n } from './data-model-pipeline.i18n';

/** 数据模型流程图的语言参数 */
export type DataModelPipelineProps = Readonly<{ lang?: Lang }>;

const lines = (pair: readonly [string, string]) => [
  { text: pair[0], font: { size: 13 } },
  { text: pair[1], font: { size: 11 }, fill: 'gray' },
];

/** 展示从外部数据经字段契约约束到规范化行与后续处理的主流程 */
const DataModelPipeline: FC<DataModelPipelineProps> = props => {
  const { lang = 'zh' } = props;
  const t = dataModelPipelineI18n[lang];

  return (
    <PreviewFlowDiagram
      {...logicFigureGraphProps()}
      relationKinds={logicFigureRelationKinds}
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      <FlowLayout id="data-model-pipeline" kind="linear" direction="right" align="center">
        <FlowEntities items={[{ id: 'rows', role: 'activity', text: lines(t.rows) }]} />

        <FlowLayout
          id="canonical-col"
          kind="linear"
          direction="down"
          gap={24}
          align="center"
          excludeFromBounds={['contract']}
        >
          <FlowEntities
            items={[
              {
                id: 'contract',
                role: 'activity',
                kind: LogicFigureEntityKind.Secondary,
                text: lines(t.contract),
              },
              {
                id: 'canonical',
                role: 'activity',
                kind: LogicFigureEntityKind.Important,
                text: lines(t.canonical),
              },
            ]}
          />
        </FlowLayout>

        <FlowEntities items={[{ id: 'consumers', role: 'activity', text: lines(t.consumers) }]} />
      </FlowLayout>

      <FlowRelations
        items={[
          { source: 'rows', target: 'canonical' },
          {
            source: { id: 'contract', side: 'bottom' },
            target: { id: 'canonical', side: 'top' },
            role: BuiltinRelationRole.Dependency,
            kind: LogicFigureRelationKind.Secondary,
          },
          { source: 'canonical', target: 'consumers' },
        ]}
      />
    </PreviewFlowDiagram>
  );
};

export default DataModelPipeline;
